// 应用级同步器单例：index.ts（启动扫描）与 api.ts（手动同步）共用
import { config } from "./config";
import { repo } from "./db";
import { createSyncer } from "./obsidian";

export const syncer = createSyncer(repo, config.obsidianPublishDir);
