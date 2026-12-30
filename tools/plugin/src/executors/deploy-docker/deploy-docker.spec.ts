import type { ExecutorContext } from "@nx/devkit";
import axios from "axios";
import { exec } from "child_process";
import executor from "./deploy-docker.ts";

vi.mock("child_process", () => ({ exec: vi.fn() }));
vi.mock("timers/promises", () => ({ setTimeout: vi.fn() }));
vi.mock("axios", () => ({ default: { post: vi.fn() } }));

const context = { projectName: "gameserver" } as ExecutorContext;
const railway = { serviceId: "service", environmentId: "environment" };

describe("DeployDocker Executor", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.resetAllMocks();
    });

    it.each([
        { branch: "feature/x", event: "push" },
        { branch: "feature/x", event: "pull_request" },
        { branch: "", event: "pull_request" }
    ])("skips branch '$branch' on $event", async ({ branch, event }) => {
        for (const key of ["GITHUB_HEAD_REF", "GITHUB_REF_NAME", "GITHUB_REF"]) vi.stubEnv(key, "");
        vi.stubEnv("NX_BRANCH", branch);
        vi.stubEnv("GITHUB_EVENT_NAME", event);

        const output = await executor({ railway }, context);

        expect(output.success).toBe(true);
        expect(output.message).toContain("Skipping");
        expect(exec).not.toHaveBeenCalled();
    });

    it("fails on main without registry credentials", async () => {
        vi.stubEnv("NX_BRANCH", "master");
        vi.stubEnv("GITHUB_EVENT_NAME", "push");
        vi.stubEnv("GITHUB_TOKEN", "");
        vi.spyOn(console, "error").mockImplementation(() => undefined);

        const output = await executor({ railway }, context);

        expect(output).toEqual({ success: false, message: "GitHub credentials not found" });
    });

    describe("on master", () => {
        const started = { data: { data: { serviceInstanceDeployV2: "deployment" } } };
        const status = (value: string) => ({ data: { data: { deployment: { status: value } } } });

        beforeEach(() => {
            vi.stubEnv("NX_BRANCH", "master");
            vi.stubEnv("GITHUB_EVENT_NAME", "push");
            vi.stubEnv("GITHUB_TOKEN", "github-token");
            vi.stubEnv("RAILWAY_TOKEN", "railway-token");
            vi.spyOn(console, "error").mockImplementation(() => undefined);
            vi.mocked(exec).mockImplementation(((_command: string, done: (error: null) => void) =>
                done(null)) as unknown as typeof exec);
        });

        it("deploys the configured service and waits until it runs", async () => {
            vi.mocked(axios.post)
                .mockResolvedValueOnce(started)
                .mockResolvedValueOnce(status("DEPLOYING"))
                .mockRejectedValueOnce(new Error("socket hang up"))
                .mockResolvedValueOnce(status("SUCCESS"));

            const output = await executor({ railway }, context);

            expect(output.success).toBe(true);
            expect(axios.post).toHaveBeenCalledTimes(4);
            expect(vi.mocked(axios.post).mock.calls[0][1]).toMatchObject({ variables: railway });
        });

        it("fails when Railway rejects the deploy", async () => {
            vi.mocked(axios.post).mockResolvedValueOnce({
                data: { data: null, errors: [{ message: "Not Authorized" }] }
            });

            const output = await executor({ railway }, context);

            expect(output).toEqual({
                success: false,
                message: "Railway request failed: Not Authorized"
            });
        });

        it("fails when the new deployment crashes", async () => {
            vi.mocked(axios.post)
                .mockResolvedValueOnce(started)
                .mockResolvedValueOnce(status("CRASHED"));

            const output = await executor({ railway }, context);

            expect(output.success).toBe(false);
            expect(output.message).toContain("CRASHED");
        });

        it("fails when the deployment does not start in time", async () => {
            vi.mocked(axios.post).mockResolvedValueOnce(started).mockResolvedValue(status("BUILDING"));

            const output = await executor({ railway }, context);

            expect(output.success).toBe(false);
            expect(output.message).toContain("last status: BUILDING");
        });

        it("only pushes the image without a Railway service", async () => {
            const output = await executor({}, context);

            expect(output.success).toBe(true);
            expect(axios.post).not.toHaveBeenCalled();
        });
    });
});
