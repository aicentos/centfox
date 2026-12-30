/**
 * 内置社区插件市场坐标。
 *
 * 发行方可以用 `CENTFOX_OPEN_MARKETPLACE_REPOSITORY` 把内置来源替换成自己的 fork；
 * 未配置时使用 Centfox 官方源，用户不可删除、不可停用。
 */

/** 内置来源的固定 id：缓存目录、升级对账和默认 IPC 参数都以它为准。 */
export const DEFAULT_MARKETPLACE_SOURCE_ID = "centfox-official";
export const OFFICIAL_MARKETPLACE_REPOSITORY = "https://github.com/aicentos/centfox-official-marketplace";
export const OFFICIAL_MARKETPLACE_NAME = "Community Plugin Marketplace";
export const OFFICIAL_MARKETPLACE_REF = "gh-pages";

/**
 * 社区索引（ADR-0248）：收录所有带 `centfox-plugin` topic 的公开仓库，条目未经审核。
 * 只随官方发行注册；fork 发行替换官方源后不会带上它。用户可以停用，不能删除。
 */
export const COMMUNITY_MARKETPLACE_SOURCE_ID = "centfox-community";
export const COMMUNITY_MARKETPLACE_REPOSITORY = "https://github.com/aicentos/centfox-community";
export const COMMUNITY_MARKETPLACE_NAME = "Centfox Community";
export const COMMUNITY_MARKETPLACE_REF = "plugins-index";
