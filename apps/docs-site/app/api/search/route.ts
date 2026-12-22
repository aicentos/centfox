export const dynamic = "force-static";

import { buildSearchIndex } from "@/lib/search-index";
import { source } from "@/lib/source";
import { createFromSource } from "fumadocs-core/search/server";

const search = createFromSource(source, { buildIndex: buildSearchIndex });
// 静态导出没有服务端搜索：导出全量索引，客户端本地检索（fumadocs static search）。
export const GET = process.env.DOCS_STATIC_EXPORT === "1" ? search.staticGET : search.GET;
