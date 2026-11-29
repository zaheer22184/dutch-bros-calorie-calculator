/* Minimal GitHub REST API client for the admin API.
 * Reads and commits the repo files that are the site's source of truth:
 * content/*.json, content/site.json, users.json.
 * The token (GITHUB_TOKEN) is an environment variable; it is never
 * logged and never returned to the browser.
 */
import { b64EncodeText, b64DecodeText } from "./auth.js";

const API = "https://api.github.com";

function repoParts(env) {
  const repo = (env.GITHUB_REPO || "").trim();
  const [owner, name] = repo.split("/");
  if (!owner || !name) throw new Error("GITHUB_REPO is not configured (expected owner/repo)");
  return { owner, name };
}

export function branch(env) {
  return (env.GITHUB_BRANCH || "main").trim() || "main";
}

export function repoLabel(env) {
  return (env.GITHUB_REPO || "").trim();
}

export async function gh(env, method, path, body) {
  if (!env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN is not configured");
  const res = await fetch(API + path, {
    method,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "dutch-bros-admin",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    const e = new Error((data && data.message) || `GitHub API error (${res.status})`);
    e.status = res.status;
    throw e;
  }
  return data;
}

/** Read a repo file. Returns { text, sha } or null when it does not exist. */
export async function getFile(env, path) {
  const { owner, name } = repoParts(env);
  try {
    const data = await gh(env, "GET", `/repos/${owner}/${name}/contents/${path}?ref=${branch(env)}`);
    if (data.type !== "file" || !data.content) return null;
    return { text: b64DecodeText(data.content), sha: data.sha };
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

/** Read a repo file as JSON. Returns { data, sha } or null. */
export async function getJsonFile(env, path) {
  const f = await getFile(env, path);
  if (!f) return null;
  return { data: JSON.parse(f.text), sha: f.sha };
}

/** Create or update a repo file. Returns the new commit SHA (or null). */
export async function putFile(env, path, text, message, sha) {
  const { owner, name } = repoParts(env);
  const body = { message, content: b64EncodeText(text), branch: branch(env) };
  if (sha) body.sha = sha;
  const data = await gh(env, "PUT", `/repos/${owner}/${name}/contents/${path}`, body);
  return data && data.commit ? data.commit.sha : null;
}

/** File names in a repo directory (files only). */
export async function listDir(env, path) {
  const { owner, name } = repoParts(env);
  const data = await gh(env, "GET", `/repos/${owner}/${name}/contents/${path}?ref=${branch(env)}`);
  if (!Array.isArray(data)) return [];
  return data.filter((e) => e.type === "file").map((e) => e.name);
}

/** Latest commit on the branch. */
export async function getLastCommit(env) {
  const { owner, name } = repoParts(env);
  const data = await gh(
    env,
    "GET",
    `/repos/${owner}/${name}/commits?sha=${encodeURIComponent(branch(env))}&per_page=1`
  );
  if (!Array.isArray(data) || !data.length) return null;
  const c = data[0];
  return {
    sha: c.sha,
    message: String(c.commit.message || "").split("\n")[0],
    author: c.commit.author?.name || c.author?.login || "",
    date: c.commit.author?.date || "",
    url: c.html_url,
  };
}
