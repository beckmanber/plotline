/** Recent pull requests and workflow runs, read once with the GitHub CLI. */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const exec = promisify(execFile);

type PullRequest = {
  number: number;
  state: string;
  createdAt: string;
  mergedAt: string | null;
  closedAt: string | null;
};
type WorkflowRun = { workflowName: string; conclusion: string; createdAt: string };
export type GitHubSnapshot = { pulls: PullRequest[]; runs: WorkflowRun[] };

/** Runs are kept only when they belong to `head`, the commit the film ends on. */
export async function readGitHub(slug: string, head: string): Promise<GitHubSnapshot> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(slug) || slug.startsWith("-"))
    throw new Error("Use --github owner/repository");
  const read = async (command: string, limit: number, fields: string, ...more: string[]) => {
    const args = [command, "list", "--limit", String(limit), "--json", fields, ...more, "--repo", slug];
    return JSON.parse((await exec("gh", args, { timeout: 15_000 })).stdout);
  };
  const [pulls, runs]: [PullRequest[], (WorkflowRun & { headSha: string })[]] = await Promise.all([
    read("pr", 50, "number,state,createdAt,mergedAt,closedAt", "--state", "all"),
    read("run", 10, "workflowName,conclusion,createdAt,headSha"),
  ]);
  return {
    pulls,
    runs: runs.filter((run) => run.headSha === head).map(({ headSha, ...run }) => run),
  };
}
