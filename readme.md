<div align="center">
  <img
    src="docs/assets/logo.svg"
    alt="graphql-pluck-types — Extract TypeScript interface definitions from a GraphQL schema SDL string"
    width="720"
  >
</div>

<p align="center">
  <strong
    >Extract TypeScript interface definitions from a GraphQL schema SDL
    string</strong
  >
</p>

<p align="center">
  <a
    href="https://github.com/mstuart/graphql-pluck-types/actions/workflows/main.yml"
    ><img
      src="https://github.com/mstuart/graphql-pluck-types/actions/workflows/main.yml/badge.svg"
      alt="CI"
    ></a
  >
  <a href="LICENSE"
    ><img
      src="https://img.shields.io/badge/license-MIT-blue.svg"
      alt="License: MIT"
    ></a
  >
  <a href="https://www.npmjs.com/package/graphql-pluck-types"
    ><img
      src="https://img.shields.io/npm/v/graphql-pluck-types?label=npm"
      alt="npm"
    ></a
  >
  <a href="https://deepwiki.com/mstuart/graphql-pluck-types"
    ><img src="https://deepwiki.com/badge.svg" alt="Ask DeepWiki"></a
  >
  <a href="https://socket.dev/npm/package/graphql-pluck-types"
    ><img
      src="https://socket.dev/api/badge/npm/package/graphql-pluck-types"
      alt="Socket"
    ></a
  >
  <img
    src="https://img.shields.io/badge/node-%E2%89%A522-339933.svg"
    alt="Node 22+"
  >
</p>

---

## Install

```sh
npm install graphql-pluck-types
```

## Usage

```js
import pluckTypes from "graphql-pluck-types";

const sdl = `
	type User {
		id: ID!
		name: String!
		email: String
		posts: [Post!]!
	}

	type Post {
		id: ID!
		title: String!
		body: String
	}

	enum Role {
		ADMIN
		USER
	}

	input CreateUserInput {
		name: String!
		email: String!
		role: Role!
	}
`;

const ts = pluckTypes(sdl);
console.log(ts);
```

Output:

```ts
export interface User {
  id: string;
  name: string;
  email: string | null;
  posts: Post[];
}

export interface Post {
  id: string;
  title: string;
  body: string | null;
}

export interface CreateUserInput {
  name: string;
  email: string;
  role: Role;
}

export enum Role {
  ADMIN = "ADMIN",
  USER = "USER",
}
```

### Custom Scalars

```js
const ts = pluckTypes(sdl, {
  scalars: {
    DateTime: "Date",
    JSON: "unknown",
  },
});
```

## API

### `pluckTypes(sdl, options?)`

#### sdl

Type: `string`

A GraphQL schema definition language string.

#### options

Type: `object`

##### scalars

Type: `Record<string, string>`\
Default: `{String: 'string', Int: 'number', Float: 'number', Boolean: 'boolean', ID: 'string'}`

Custom scalar type mappings from GraphQL scalar names to TypeScript types.

#### Return value

Type: `string`

TypeScript source code with exported interfaces and enums.

### Limitations

- Does not handle `union` or `scalar` declarations
- Does not resolve `extend type`
- Field arguments are stripped (only field name and return type are extracted)
- Input types describe fields as required TypeScript properties, using `| null` for nullable GraphQL types. Input defaults are not represented, so these interfaces do not model omission of nullable or defaulted input fields.
- Designed for the 90% use case — use `graphql-codegen` for advanced needs

## Related

- [graphql-codegen](https://github.com/dotansimha/graphql-code-generator) — Full-featured GraphQL code generator

## License

MIT
