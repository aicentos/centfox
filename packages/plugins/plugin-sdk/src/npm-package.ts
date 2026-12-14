import { Type, type Static } from "@sinclair/typebox";
import { Value } from "@sinclair/typebox/value";
import { PluginIdSchema, PluginVersionSchema } from "./manifest-schema.js";
import { validatePluginRelativePath } from "./manifest.js";

export const CENTFOX_NPM_PACKAGE_SCHEMA_VERSION = 1 as const;

export const CentfoxNpmPluginMetadataSchema = Type.Object(
	{
		schemaVersion: Type.Literal(CENTFOX_NPM_PACKAGE_SCHEMA_VERSION),
		type: Type.Literal("desktop-plugin"),
		pluginId: PluginIdSchema,
		archive: Type.String({ minLength: 1 }),
	},
	{ additionalProperties: false },
);

export type CentfoxNpmPluginMetadata = Static<typeof CentfoxNpmPluginMetadataSchema>;

export interface CentfoxNpmPluginPackage {
	name: string;
	version: string;
	centfox: CentfoxNpmPluginMetadata;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Parse the npm distribution envelope without trusting package-owned metadata. */
export function parseCentfoxNpmPluginPackage(value: unknown): CentfoxNpmPluginPackage {
	if (!isRecord(value)) throw new Error("Invalid npm plugin package: package.json must contain an object");
	if (typeof value.name !== "string" || value.name.trim().length === 0) {
		throw new Error("Invalid npm plugin package: name is required");
	}
	if (!Value.Check(PluginVersionSchema, value.version)) {
		throw new Error("Invalid npm plugin package: version must be a semantic version");
	}
	if (!Value.Check(CentfoxNpmPluginMetadataSchema, value.centfox)) {
		throw new Error("Invalid npm plugin package: package.json#centfox does not match schema version 1");
	}

	const metadata = value.centfox as CentfoxNpmPluginMetadata;
	return {
		name: value.name.trim(),
		version: value.version,
		centfox: {
			...metadata,
			archive: validatePluginRelativePath(metadata.archive.trim(), "npm archive"),
		},
	};
}
