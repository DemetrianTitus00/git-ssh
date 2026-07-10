/**
 * Registry of supported ssh-keygen key types. One table drives the init
 * prompt, the --key-type/--key-bits flags, the ssh-keygen arguments, the
 * key filename and the tests — add a type here and everything follows.
 * (Same pattern as KNOWN_HOSTS in hosts.js.)
 */
export const KEY_TYPES = {
  ed25519: { label: "ed25519 (recommended)", params: null },
  rsa: {
    label: "RSA",
    params: { name: "Key size", choices: [4096, 3072, 2048], default: 4096 }
  },
  ecdsa: {
    label: "ECDSA",
    params: { name: "Curve", choices: [384, 521, 256], default: 384 }
  },
  "ed25519-sk": {
    label: "ed25519-sk (hardware security key)",
    params: null,
    hardware: {
      note: "Touch your security key when it blinks — generation will wait for it.",
      hint: "plug it in and touch it when it blinks (requires OpenSSH 8.2+)"
    }
  },
  "ecdsa-sk": {
    label: "ecdsa-sk (hardware security key)",
    params: null,
    hardware: {
      note: "Touch your security key when it blinks — generation will wait for it.",
      hint: "plug it in and touch it when it blinks (requires OpenSSH 8.2+)"
    }
  }
};

const validTypes = () => Object.keys(KEY_TYPES).join(", ");

/**
 * ssh-keygen argv fragment for a type/param pair, e.g.
 * ["-t", "rsa", "-b", "4096"]. ECDSA's curve also travels via -b —
 * that is ssh-keygen's own interface. Validates both inputs; every
 * other helper funnels through here so validation lives once.
 */
export function keygenArgs(type, param) {
  const def = KEY_TYPES[type];
  if (!def) {
    throw new Error(`Unknown key type ${JSON.stringify(type)}. Valid: ${validTypes()}.`);
  }
  if (!def.params) {
    if (param !== undefined) {
      throw new Error(`${type} keys take no size or curve parameter.`);
    }
    return ["-t", type];
  }
  const value = param ?? def.params.default;
  if (!def.params.choices.includes(value)) {
    throw new Error(
      `Invalid ${def.params.name.toLowerCase()} for ${type}: ${param}. Valid: ${def.params.choices.join(", ")}.`
    );
  }
  return ["-t", type, "-b", String(value)];
}

/**
 * Filename fragment for the key file, e.g. rsa4096 or ed25519_sk.
 * Hyphens become underscores: `_` is the key filename's separator
 * (id_<tag>_<host>_<profile>).
 */
export function fileTag(type, param) {
  const args = keygenArgs(type, param);
  return `${type.replace(/-/g, "_")}${args[3] ?? ""}`;
}

/** Value stored in profiles.json and shown by list, e.g. "rsa-4096". */
export function keyTypeId(type, param) {
  const args = keygenArgs(type, param);
  return args[3] ? `${type}-${args[3]}` : type;
}

/**
 * Validate --key-type/--key-bits flag values (raw commander strings).
 * Both omitted → the ed25519 default. Throws the exact message init
 * shows the user, listing valid choices.
 */
export function resolveKeyTypeFlags(rawType, rawBits) {
  if (rawType === undefined && rawBits !== undefined) {
    const parameterizedTypes = Object.keys(KEY_TYPES)
      .filter((t) => KEY_TYPES[t].params)
      .join(" or ");
    throw new Error(`--key-bits: requires --key-type (${parameterizedTypes}).`);
  }
  const type = rawType === undefined ? "ed25519" : rawType.toLowerCase();
  const def = KEY_TYPES[type];
  if (!def) {
    throw new Error(`--key-type: unknown type ${JSON.stringify(rawType)}. Valid: ${validTypes()}.`);
  }
  if (rawBits === undefined) {
    return { type, param: def.params?.default };
  }
  if (!def.params) {
    throw new Error(`--key-bits: not applicable to ${type} keys.`);
  }
  const bits = Number(rawBits);
  if (!def.params.choices.includes(bits)) {
    throw new Error(
      `--key-bits: invalid value for ${type}: ${rawBits}. Valid: ${def.params.choices.join(", ")}.`
    );
  }
  return { type, param: bits };
}
