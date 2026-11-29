/* GET /api/deploy — last commit on the deploy branch (for the admin's
 * Deploy status line). Read-only; no secrets involved.
 */
import { getLastCommit, repoLabel, branch } from "../lib/github.js";
import { json, err } from "../lib/auth.js";

export async function onRequest(context) {
  const { env } = context;
  try {
    const commit = await getLastCommit(env);
    return json({ repo: repoLabel(env), branch: branch(env), commit });
  } catch (e) {
    return err(e.message || "Could not read deploy status", 500);
  }
}
