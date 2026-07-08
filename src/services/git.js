import exec from "../utils/exec.js";

export async function configureGit(
  scope,
  name,
  email
) {
  const flag =
    scope === "global"
      ? "--global"
      : "";

  await exec(
    `git config ${flag} user.name "${name}"`
  );

  await exec(
    `git config ${flag} user.email "${email}"`
  );
}