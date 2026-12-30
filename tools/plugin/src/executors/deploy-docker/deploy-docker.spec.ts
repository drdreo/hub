import type { ExecutorContext } from "@nx/devkit";
import executor from "./deploy-docker.ts";

vi.mock("child_process", () => ({ exec: vi.fn() }));

const context = { projectName: "gameserver" } as ExecutorContext;

describe("DeployDocker Executor", () => {
    afterEach(() => vi.unstubAllEnvs());

    it.each([
        { branch: "feature/x", event: "push" },
        { branch: "feature/x", event: "pull_request" },
        { branch: "", event: "pull_request" }
    ])("skips branch '$branch' on $event", async ({ branch, event }) => {
        const { exec } = await import("child_process");
        for (const key of ["GITHUB_HEAD_REF", "GITHUB_REF_NAME", "GITHUB_REF"]) vi.stubEnv(key, "");
        vi.stubEnv("NX_BRANCH", branch);
        vi.stubEnv("GITHUB_EVENT_NAME", event);

        const output = await executor({ projectId: "id", redeploy: true }, context);

        expect(output.success).toBe(true);
        expect(output.message).toContain("Skipping");
        expect(exec).not.toHaveBeenCalled();
    });

    it("fails on main without registry credentials", async () => {
        vi.stubEnv("NX_BRANCH", "master");
        vi.stubEnv("GITHUB_EVENT_NAME", "push");
        vi.stubEnv("GITHUB_TOKEN", "");
        vi.spyOn(console, "error").mockImplementation(() => undefined);

        const output = await executor({ projectId: "id" }, context);

        expect(output).toEqual({ success: false, message: "GitHub credentials not found" });
    });
});
