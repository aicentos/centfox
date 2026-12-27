import type { McpClientHandle } from "../client/index.js";

/**
 * 惰性客户端代理（ADR-0210 第二段）。
 *
 * `bindForTurn` 是同步的：给模型绑工具时不能等 stdio 握手。这里先交一个「调用真连」的句柄，
 * 真正的 `initialize` 落在第一次读/写操作里——也就是模型真的开始用这个 server 的工具时。
 *
 * 只代理 IMcpClient 的必选方法：可选的任务/订阅接口在没有实例时一律不存在，调用方本来就
 * 按可选处理。代理不吞错：起不来时抛原始错误，与预热启动失败的表现一致。
 */
export interface LazyMcpClientOptions {
	/** 每次调用结束后通知宿主，用于重置空闲回收计时。 */
	readonly onActivity?: () => void;
}

export class LazyMcpClient implements McpClientHandle {
	private client: McpClientHandle | undefined;
	private pending: Promise<McpClientHandle> | undefined;
	private suspending: Promise<void> | undefined;
	private inFlight = 0;
	private closed = false;
	private readonly onActivity?: () => void;

	constructor(
		readonly serverName: string,
		private readonly connect: () => Promise<McpClientHandle>,
		options: LazyMcpClientOptions = {},
	) {
		this.onActivity = options.onActivity;
	}

	/** 把已经起好的实例接进来（预热或首次调用完成后）。 */
	attach(client: McpClientHandle): void {
		if (this.closed) {
			void client.close().catch(() => undefined);
			return;
		}
		this.client = client;
	}

	/**
	 * 空闲回收：关掉真实进程但保留代理，下次调用经 connect 透明重启。
	 * 正在启动、正在调用或已经 idle 时返回 false。
	 */
	async suspend(): Promise<boolean> {
		if (this.closed || this.pending || this.suspending || !this.client || this.inFlight > 0) return false;
		const client = this.client;
		this.client = undefined;
		const closing = client
			.close()
			.catch(() => undefined)
			.finally(() => {
				if (this.suspending === closing) this.suspending = undefined;
			});
		this.suspending = closing;
		await closing;
		return true;
	}

	isAttached(): boolean {
		return this.client !== undefined;
	}

	/** 已接上的真实实例（未启动或已回收时为 undefined）。 */
	attachedClient(): McpClientHandle | undefined {
		return this.client;
	}

	async initialize(): Promise<never> {
		// 代理的握手由 supervisor 负责；走到这里说明有人绕过 ensure 直接初始化。
		throw new Error(`Lazy MCP client ${this.serverName} must be started through the supervisor`);
	}

	async listTools(...args: Parameters<McpClientHandle["listTools"]>) {
		return this.withActivity(async () => (await this.resolve()).listTools(...args));
	}

	async callTool(...args: Parameters<McpClientHandle["callTool"]>) {
		return this.withActivity(async () => (await this.resolve()).callTool(...args));
	}

	async listResources(...args: Parameters<McpClientHandle["listResources"]>) {
		return this.withActivity(async () => (await this.resolve()).listResources(...args));
	}

	async readResource(...args: Parameters<McpClientHandle["readResource"]>) {
		return this.withActivity(async () => (await this.resolve()).readResource(...args));
	}

	async listPrompts(...args: Parameters<McpClientHandle["listPrompts"]>) {
		return this.withActivity(async () => (await this.resolve()).listPrompts(...args));
	}

	private async withActivity<T>(run: () => Promise<T>): Promise<T> {
		this.inFlight += 1;
		try {
			return await run();
		} finally {
			this.inFlight -= 1;
			if (!this.closed) this.onActivity?.();
		}
	}

	async close(): Promise<void> {
		this.closed = true;
		await this.suspending?.catch(() => undefined);
		await this.pending?.catch(() => undefined);
		const client = this.client;
		this.client = undefined;
		this.pending = undefined;
		await client?.close();
	}

	getName(): string {
		return this.serverName;
	}

	getPid(): number | undefined {
		return this.client?.getPid();
	}

	isClientInitialized(): boolean {
		return this.client?.isClientInitialized() ?? false;
	}

	private async resolve(): Promise<McpClientHandle> {
		if (this.closed) throw new Error(`MCP server connection is closed: ${this.serverName}`);
		if (this.suspending) await this.suspending;
		if (this.closed) throw new Error(`MCP server connection is closed: ${this.serverName}`);
		if (this.client) return this.client;
		this.pending ??= this.connect().finally(() => {
			this.pending = undefined;
		});
		const client = await this.pending;
		if (this.closed) {
			await client.close().catch(() => undefined);
			throw new Error(`MCP server connection is closed: ${this.serverName}`);
		}
		return client;
	}
}
