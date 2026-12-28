const defaultScalars = {
  Boolean: "boolean",
  Float: "number",
  ID: "string",
  Int: "number",
  String: "string",
};

const DEFINITION_KINDS = new Set(["enum", "input", "interface", "type"]);
const FIELD_PUNCTUATION = new Set([
  "!",
  "(",
  ")",
  ":",
  "=",
  "@",
  "[",
  "]",
  "{",
  "}",
]);
const SIMPLE_TYPE_PATTERN = /^[\w$.\[\]]+$/v;
const NAME_TOKEN_PATTERN = /^[_A-Za-z][_0-9A-Za-z]*$/v;
const IGNORED_CHARACTER_PATTERN = /[\s,]/v;

function stripComments(sdl) {
  let cleaned = "";
  let cursor = 0;

  while (cursor < sdl.length) {
    if (sdl[cursor] === '"') {
      const end = skipQuotedString(sdl, cursor);
      cleaned += sdl.slice(cursor, end);
      cursor = end;
    } else if (sdl[cursor] === "#") {
      while (
        cursor < sdl.length &&
        sdl[cursor] !== "\n" &&
        sdl[cursor] !== "\r"
      ) {
        cursor += 1;
      }
    } else {
      cleaned += sdl[cursor];
      cursor += 1;
    }
  }

  return cleaned;
}

function resolveType(typeString, scalars) {
  const trimmed = typeString.trim();
  const isNonNull = trimmed.endsWith("!");
  const baseType = isNonNull ? trimmed.slice(0, -1) : trimmed;

  if (baseType.startsWith("[") && baseType.endsWith("]")) {
    const resolvedInner = resolveType(baseType.slice(1, -1), scalars);
    const resolvedList = SIMPLE_TYPE_PATTERN.test(resolvedInner)
      ? `${resolvedInner}[]`
      : `Array<${resolvedInner}>`;
    return isNonNull ? resolvedList : `${resolvedList} | null`;
  }

  const resolved = resolveBaseType(baseType, scalars);
  if (isNonNull) {
    return resolved;
  }
  const nullableType = SIMPLE_TYPE_PATTERN.test(resolved)
    ? resolved
    : `(${resolved})`;
  return `${nullableType} | null`;
}

function resolveBaseType(typeName, scalars) {
  const trimmed = typeName.trim();
  return Object.hasOwn(scalars, trimmed) ? scalars[trimmed] : trimmed;
}

function isNameStart(character) {
  const code = character?.codePointAt(0) ?? 0;
  return (
    character === "_" ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  );
}

function isNameContinuation(character) {
  const code = character?.codePointAt(0) ?? 0;
  return isNameStart(character) || (code >= 48 && code <= 57);
}

function isNumberStart(character) {
  const code = character?.codePointAt(0) ?? 0;
  return character === "-" || (code >= 48 && code <= 57);
}

function isNumberContinuation(character) {
  const code = character?.codePointAt(0) ?? 0;
  return (
    character === "+" ||
    character === "-" ||
    character === "." ||
    character === "E" ||
    character === "e" ||
    (code >= 48 && code <= 57)
  );
}

function skipQuotedString(body, start) {
  const block = body.startsWith('"""', start);
  let cursor = start + (block ? 3 : 1);
  const terminator = block ? '"""' : '"';

  while (cursor < body.length) {
    if (block && body.startsWith('\\"""', cursor)) {
      cursor += 4;
    } else if (!block && body[cursor] === "\\") {
      cursor += 2;
    } else if (body.startsWith(terminator, cursor)) {
      return cursor + terminator.length;
    } else {
      cursor += 1;
    }
  }

  return cursor;
}

function tokenizeFields(body) {
  const tokens = [];
  let cursor = 0;

  while (cursor < body.length) {
    const character = body[cursor];
    if (character === '"') {
      cursor = skipQuotedString(body, cursor);
      tokens.push('"');
    } else if (isNameStart(character)) {
      const start = cursor;
      cursor += 1;
      while (isNameContinuation(body[cursor])) {
        cursor += 1;
      }
      tokens.push(body.slice(start, cursor));
    } else if (isNumberStart(character)) {
      const start = cursor;
      cursor += 1;
      while (isNumberContinuation(body[cursor])) {
        cursor += 1;
      }
      tokens.push(body.slice(start, cursor));
    } else {
      if (FIELD_PUNCTUATION.has(character)) {
        tokens.push(character);
      }
      cursor += 1;
    }
  }

  return tokens;
}

function skipBalanced(tokens, start, opening, closing) {
  let cursor = start;
  let depth = 0;
  while (cursor < tokens.length) {
    if (tokens[cursor] === opening) {
      depth += 1;
    } else if (tokens[cursor] === closing) {
      depth -= 1;
      if (depth === 0) {
        return cursor + 1;
      }
    }
    cursor += 1;
  }
  return cursor;
}

function skipParenthesized(tokens, start) {
  return skipBalanced(tokens, start, "(", ")");
}

function skipDefaultValue(tokens, start) {
  if (tokens[start] === "{") {
    return skipBalanced(tokens, start, "{", "}");
  }
  if (tokens[start] === "[") {
    return skipBalanced(tokens, start, "[", "]");
  }
  return Math.min(start + 1, tokens.length);
}

function readFieldType(tokens, start) {
  let cursor = start;
  if (tokens[cursor] === "[") {
    const inner = readFieldType(tokens, cursor + 1);
    if (!inner || tokens[inner.cursor] !== "]") {
      return;
    }
    cursor = inner.cursor + 1;
  } else if (NAME_TOKEN_PATTERN.test(tokens[cursor] ?? "")) {
    cursor += 1;
  } else {
    return;
  }

  if (tokens[cursor] === "!") {
    cursor += 1;
  }

  return { cursor, type: tokens.slice(start, cursor).join("") };
}

function parseFields(body, scalars) {
  const fields = [];
  const tokens = tokenizeFields(body);

  for (let index = 0; index < tokens.length; index += 1) {
    const name = tokens[index];
    if (name === "@") {
      const argumentStart = index + 2;
      index =
        (tokens[argumentStart] === "("
          ? skipParenthesized(tokens, argumentStart)
          : argumentStart) - 1;
      continue;
    }
    if (!NAME_TOKEN_PATTERN.test(name)) {
      continue;
    }

    let cursor = index + 1;
    if (tokens[cursor] === "(") {
      cursor = skipParenthesized(tokens, cursor);
    }

    if (tokens[cursor] !== ":") {
      continue;
    }

    const fieldType = readFieldType(tokens, cursor + 1);
    if (fieldType) {
      fields.push({ name, type: resolveType(fieldType.type, scalars) });
      const next =
        tokens[fieldType.cursor] === "="
          ? skipDefaultValue(tokens, fieldType.cursor + 1)
          : fieldType.cursor;
      index = next - 1;
    }
  }

  return fields;
}

function skipIgnoredCharacters(source, start) {
  let cursor = start;
  while (IGNORED_CHARACTER_PATTERN.test(source[cursor] ?? "")) {
    cursor += 1;
  }
  return cursor;
}

function readName(source, start) {
  if (!isNameStart(source[start])) {
    return;
  }
  let cursor = start + 1;
  while (isNameContinuation(source[cursor])) {
    cursor += 1;
  }
  return { cursor, value: source.slice(start, cursor) };
}

function readBracedBody(source, start) {
  let cursor = start + 1;
  let depth = 1;
  while (cursor < source.length) {
    if (source[cursor] === '"') {
      cursor = skipQuotedString(source, cursor);
    } else if (source[cursor] === "{") {
      depth += 1;
      cursor += 1;
    } else if (source[cursor] === "}") {
      depth -= 1;
      if (depth === 0) {
        return { body: source.slice(start + 1, cursor), cursor: cursor + 1 };
      }
      cursor += 1;
    } else {
      cursor += 1;
    }
  }
}

function skipParenthesizedSource(source, start) {
  let cursor = start;
  let depth = 0;

  while (cursor < source.length) {
    if (source[cursor] === '"') {
      cursor = skipQuotedString(source, cursor);
    } else if (source[cursor] === "(") {
      depth += 1;
      cursor += 1;
    } else if (source[cursor] === ")") {
      depth -= 1;
      cursor += 1;
      if (depth === 0) {
        return cursor;
      }
    } else {
      cursor += 1;
    }
  }
}

function skipDirective(source, start) {
  const name = readName(source, skipIgnoredCharacters(source, start + 1));
  if (!name) {
    return;
  }

  const cursor = skipIgnoredCharacters(source, name.cursor);
  return source[cursor] === "("
    ? skipParenthesizedSource(source, cursor)
    : cursor;
}

function skipImplementsClause(source, start) {
  const clause = readName(source, start);
  if (clause?.value !== "implements") {
    return start;
  }

  let cursor = skipIgnoredCharacters(source, clause.cursor);
  if (source[cursor] === "&") {
    cursor = skipIgnoredCharacters(source, cursor + 1);
  }

  const firstInterface = readName(source, cursor);
  if (!firstInterface) {
    return;
  }
  const { cursor: firstInterfaceCursor } = firstInterface;
  cursor = skipIgnoredCharacters(source, firstInterfaceCursor);

  while (source[cursor] === "&") {
    const interfaceName = readName(
      source,
      skipIgnoredCharacters(source, cursor + 1)
    );
    if (!interfaceName) {
      return;
    }
    const { cursor: interfaceCursor } = interfaceName;
    cursor = skipIgnoredCharacters(source, interfaceCursor);
  }

  return cursor;
}

function readDefinitionOpening(source, start, kind) {
  let cursor = skipIgnoredCharacters(source, start);

  if (kind === "interface" || kind === "type") {
    const next = skipImplementsClause(source, cursor);
    if (next === undefined) {
      return;
    }
    cursor = next;
  }

  while (source[cursor] === "@") {
    const next = skipDirective(source, cursor);
    if (next === undefined) {
      return;
    }
    cursor = skipIgnoredCharacters(source, next);
  }

  return source[cursor] === "{" ? cursor : undefined;
}

function parseDefinitions(source) {
  const definitions = [];
  let cursor = 0;

  while (cursor < source.length) {
    if (source[cursor] === '"') {
      cursor = skipQuotedString(source, cursor);
      continue;
    }
    const kind = readName(source, cursor);
    if (!kind) {
      cursor += 1;
      continue;
    }
    const { cursor: kindCursor, value: kindValue } = kind;
    cursor = kindCursor;
    if (!DEFINITION_KINDS.has(kindValue)) {
      continue;
    }

    const name = readName(source, skipIgnoredCharacters(source, cursor));
    const opening = name
      ? readDefinitionOpening(source, name.cursor, kindValue)
      : undefined;
    const block =
      opening !== undefined && source[opening] === "{"
        ? readBracedBody(source, opening)
        : undefined;
    if (name && block) {
      const { cursor: blockCursor, body } = block;
      const { value: nameValue } = name;
      definitions.push({ body, kind: kindValue, name: nameValue });
      cursor = blockCursor;
    }
  }

  return definitions;
}

function parseEnumValues(body) {
  const values = [];
  const tokens = tokenizeFields(body);

  for (let index = 0; index < tokens.length; index += 1) {
    const value = tokens[index];
    if (value === "@") {
      const argumentStart = index + 2;
      index =
        (tokens[argumentStart] === "("
          ? skipParenthesized(tokens, argumentStart)
          : argumentStart) - 1;
      continue;
    }
    if (NAME_TOKEN_PATTERN.test(value)) {
      values.push(value);
    }
  }

  return values;
}

export default function pluckTypes(sdl, options = {}) {
  const scalars = { ...defaultScalars, ...options.scalars };
  const cleaned = stripComments(sdl);
  const definitions = parseDefinitions(cleaned);
  const output = [];

  // Match type blocks
  for (const { body, kind, name } of definitions) {
    if (kind === "enum") {
      continue;
    }
    const fields = parseFields(body, scalars);

    const fieldLines = fields.map((field) => `\t${field.name}: ${field.type};`);

    output.push(`export interface ${name} {\n${fieldLines.join("\n")}\n}`);
  }

  // Match enum blocks
  for (const { body, kind, name } of definitions) {
    if (kind !== "enum") {
      continue;
    }
    const values = parseEnumValues(body);

    const valueLines = values.map((value) => `\t${value} = '${value}',`);

    output.push(`export enum ${name} {\n${valueLines.join("\n")}\n}`);
  }

  return `${output.join("\n\n")}\n`;
}
