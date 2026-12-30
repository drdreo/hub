import { type ExecutorContext, logger } from "@nx/devkit";
import { default as axios } from "axios";
import { exec } from "child_process";
import { setTimeout as sleep } from "timers/promises";
import { promisify } from "util";
import { getCurrentBranch, isNonMainBuild } from "../../lib/branch.ts";
import type { DeployDockerExecutorSchema, RailwayTarget } from "./schema.d.ts";

const asyncExec = promisify(exec);

const POLL_INTERVAL_MS = 5_000;
const MAX_POLLS = 60;

// Railway deployment states that end the wait. An idle service goes to sleep after it ran.
const RUNNING = ["SUCCESS", "SLEEPING"];
const NOT_RUNNING = ["FAILED", "CRASHED", "SKIPPED", "NEEDS_APPROVAL", "REMOVING", "REMOVED"];

const runExecutor = async (options: DeployDockerExecutorSchema, context: ExecutorContext) => {
    // The image is tagged "latest" and redeploys the live Railway service, so CI may only push it from main.
    const branch = getCurrentBranch();
    if (isNonMainBuild(branch)) {
        const message = `Skipping docker deploy of ${context.projectName} on non-main branch '${branch}'`;
        logger.info(message);
        return { success: true, message };
    }

    try {
        // Default registry and image name if not provided
        const registry = options.registry || "ghcr.io";
        const username = process.env.GITHUB_ACTOR || "drdreo";

        const imageName = `${registry}/${username}/${context.projectName}`.toLowerCase();
        const imageTag = options.imageTag || "latest";
        const image = `${imageName}:${imageTag}`;

        const dockerFile = options.dockerFile || `apps/${context.projectName}/Dockerfile`;

        await loginToRegistry(registry, username);

        await buildDockerImage(dockerFile, image);

        await pushDockerImage(image);

        if (options.railway) {
            await deployToRailway(options.railway);
        }

        return {
            success: true,
            message: `Deployed ${context.projectName} successfully`
        };
    } catch (error) {
        console.error("Deployment failed:", error);

        return {
            success: false,
            message: error instanceof Error ? error.message : "Unknown error"
        };
    }
};

async function loginToRegistry(registry: string, username: string) {
    const token = process.env.GITHUB_TOKEN;

    if (!username || !token) {
        throw new Error("GitHub credentials not found");
    }

    logger.log(`Logging in to ${registry} as ${username}`);
    await asyncExec(`echo ${token} | docker login ${registry} -u ${username} --password-stdin`);
}

async function buildDockerImage(dockerFile: string, tag: string) {
    logger.log(`Building docker image: ${dockerFile} -t ${tag}`);
    const buildCommand = `docker build -t ${tag} -f ${dockerFile} .`;
    await asyncExec(buildCommand);
}

async function pushDockerImage(image: string) {
    logger.log(`Pushing docker image: ${image}`);
    await asyncExec(`docker push ${image}`);
}

/** Deploys the image that the service is configured with and waits until it runs. Throws if it does not. */
async function deployToRailway({ serviceId, environmentId }: RailwayTarget) {
    if (!process.env.RAILWAY_TOKEN) {
        throw new Error("RAILWAY_TOKEN environment variable is not set");
    }

    const { serviceInstanceDeployV2: deploymentId } = await railwayRequest<{
        serviceInstanceDeployV2: string;
    }>(
        `mutation deploy($serviceId: String!, $environmentId: String!) {
            serviceInstanceDeployV2(serviceId: $serviceId, environmentId: $environmentId)
        }`,
        { serviceId, environmentId }
    );
    logger.log(`Started Railway deployment ${deploymentId} of service ${serviceId}`);

    await waitForDeployment(deploymentId);
}

async function waitForDeployment(deploymentId: string) {
    let status = "unknown";

    for (let poll = 0; poll < MAX_POLLS; poll++) {
        await sleep(POLL_INTERVAL_MS);
        try {
            const { deployment } = await railwayRequest<{ deployment: { status: string } }>(
                `query deploymentStatus($id: String!) { deployment(id: $id) { status } }`,
                { id: deploymentId }
            );
            status = deployment.status;
        } catch (error) {
            // The deployment already started, so a failed status request says nothing about its result
            logger.warn(error instanceof Error ? error.message : String(error));
            continue;
        }

        if (RUNNING.includes(status)) {
            logger.log(`Railway deployment ${deploymentId} is running`);
            return;
        }
        if (NOT_RUNNING.includes(status)) {
            throw new Error(`Railway deployment ${deploymentId} ended with status ${status}`);
        }
    }

    throw new Error(`Railway deployment ${deploymentId} did not start in time, last status: ${status}`);
}

async function railwayRequest<T>(query: string, variables: Record<string, string>): Promise<T> {
    let body;
    try {
        const response = await axios.post(
            "https://backboard.railway.com/graphql/v2",
            { query, variables },
            { headers: { Authorization: `Bearer ${process.env.RAILWAY_TOKEN}` }, timeout: 10_000 }
        );
        body = response.data;
    } catch (error) {
        // eslint-disable-next-line preserve-caught-error -- the axios error contains the token and would be logged
        throw new Error(
            `Railway request failed: ${error instanceof Error ? error.message : String(error)}`
        );
    }

    if (body.errors) {
        throw new Error(
            `Railway request failed: ${body.errors.map((e: { message: string }) => e.message).join(", ")}`
        );
    }
    return body.data;
}

export default runExecutor;
