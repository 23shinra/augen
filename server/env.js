import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = process.env.AUGEN_ROOT || dirname(dirname(fileURLToPath(import.meta.url)));

/** Настройки из .env. То, что уже задано в окружении, важнее файла. */
const file = join(ROOT, ".env");
if (existsSync(file)) process.loadEnvFile(file);
