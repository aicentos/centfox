import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
	type JSX,
	type DragEvent as ReactDragEvent,
	type PointerEvent as ReactPointerEvent,
	type ReactNode,
	type RefObject,
} from "react";
import { createConnectedTabOutlineGeometry } from "./connected-tab-outline";
import { hasReachedTabDragDistance, moveTabKey } from "./tab-drag";

function cn(...parts: Array<string | false | null | undefined>): string {
	return parts.filter(Boolean).join(" ");
}

export interface TabBarItem<T extends string> {
	key: T;
	label: string;
	/** string 视为 iconify class；其余按 React 节点渲染（插件 tab 自带 icon） */
	icon?: ReactNode;
	/** 可选未读小红点（>0 显示） */
	badge?: number;
	/** 为 true 时显示关闭按钮，点击触发 onRemove（文件等固定 tab 不可移除） */
	removable?: boolean;
}

export interface TabBarDragBounds {
	bottom: number;
	height: number;
	left: number;
	right: number;
	top: number;
	width: number;
}

export interface TabBarDragEvent<T extends string> {
	bounds: TabBarDragBounds;
	cancelled: boolean;
	key: T;
	point: { x: number; y: number };
}

export interface TabBarProps<T extends string> {
	items: TabBarItem<T>[];
	value: T;
	onChange: (value: T) => void;
	className?: string;
	/** 容器尺寸正在变化时设为 true，激活指示器不加淡入动画，避免抖动 */
	suppressLayoutAnimation?: boolean;
	/** 点击页签关闭按钮时触发；未传则不渲染关闭按钮。 */
	onRemove?: (key: T) => void;
	/** 关闭按钮的本地化名称；传入 onRemove 时必须同时传入。 */
	removeLabel?: string;
	/** 拖拽排序结束后回调完整的新顺序；未传则禁用拖拽 */
	onReorder?: (keys: T[]) => void;
	/** 宿主读取真实 tab 列表边界，用于把浮动 tab 拖回栏内。 */
	listRef?: RefObject<HTMLDivElement | null>;
	/** 页签指针拖拽生命周期；宿主可在拖出栏后接管为面板移动。 */
	onTabDragStart?: (event: TabBarDragEvent<T>) => void;
	onTabDragMove?: (event: TabBarDragEvent<T>) => void;
	onTabDragEnd?: (event: TabBarDragEvent<T>) => boolean | undefined;
	/**
	 * 响应式溢出回调：按当前宽度容纳不下、被收纳起来的页签 key 列表（保持原顺序）。
	 * 由父级渲染到"下拉"菜单里。传了此回调即开启响应式收纳。
	 */
	onOverflowChange?: (overflowKeys: T[]) => void;
	/** 文件拖拽悬停到非激活页签时切换页签，供内容区接管后续 drop。 */
	activateOnFileDragHover?: boolean;
	/**
	 * 页签右键菜单：组件只上抛 key 与指针坐标，菜单内容由宿主渲染。
	 * 未传时右键保持默认行为。
	 */
	onTabContextMenu?: (key: T, point: { x: number; y: number }) => void;
}

/**
 * 行的左右内边距。
 *
 * 左侧留 12px ＝ 面板左上圆角 6px ＋ 连接角外伸 6px：第一个标签的凹形连接弧正好收在
 * 面板曲线结束的位置，两段线接在同一高度上，衔接处不会出现折点。
 * 该值必须与行上的 `pl-3` 一致，否则溢出收纳会算错可用宽度。
 */
const ROW_PADDING_LEFT = 12;
const ROW_PADDING_RIGHT = 12;
/**
 * 页签之间的间隔。激活页签的轮廓向左右各外伸 `JOIN_RADIUS`（6px），间距取同值，
 * 相邻页签的曲线刚好相切而不相叠。
 */
const TAB_GAP = 6;
/**
 * 页签盒子样式，真实页签与隐藏测量层共用一份：两处类名一旦漂移，溢出计算就会量错宽度。
 * `w-full` 不在这里：它会让测量层里每个页签都拉成最宽那个，量出来的自然是错的。
 * 边框宽度留在共享类里、颜色交给两处各自决定：透明占位让切换时不产生 2px 横向抖动，
 * 测量层量到的宽度也与真实页签一致。
 */
const TAB_ITEM_CLASS =
	// 胶囊不带可见描边：页签贴在内容卡片上沿，描边会与卡片边框叠成一条双线，
	// 看上去像两个不同半径的圆角撞在一起。选中态只靠背景块区分（与参考界面一致）。
	// `border` 保留（宽度与测量层一致，去掉会让切换时抖 2px），但**不在这里写颜色**：
	// 共享类里写 `border-transparent`，选中态再加 `border-border`，两个同类工具类会互相覆盖，
	// 结果就是选中页签永远没有边框——这正是「标签没有和面板一样的边框线」的原因。
	// 颜色统一交给两处各自决定（实测层不需要颜色）。
	// 文字降到 13px：14px 粗体在 8px 圆角里显得拥挤，参考界面也是小一号。
	"flex h-8 min-w-[72px] max-w-[160px] select-none items-center gap-1.5 whitespace-nowrap rounded-t-md border border-b-0 pl-3 text-[13px] font-medium leading-none";
const FILE_DRAG_HOVER_DELAY_MS = 300;

function isFileDrag(event: ReactDragEvent<HTMLElement>): boolean {
	const types = Array.from(event.dataTransfer.types);
	return types.includes("Files") || types.includes("application/centfox-path");
}

/**
 * 贪心计算溢出 key：始终保证激活页签可见（优先占位），再按顺序从头容纳，放不下即收纳其后全部。
 * 返回保持原顺序的溢出 key 列表。
 */
function computeOverflow<T extends string>(
	items: TabBarItem<T>[],
	activeKey: T,
	avail: number,
	widthOf: (key: T) => number,
): T[] {
	if (items.length === 0) return [];
	const visible = new Set<T>();
	let used = 0;
	const take = (key: T): void => {
		used += widthOf(key);
		visible.add(key);
	};
	if (items.some((it) => it.key === activeKey)) take(activeKey);
	for (const it of items) {
		if (visible.has(it.key)) continue;
		const add = widthOf(it.key);
		if (used + add <= avail) {
			used += add;
			visible.add(it.key);
		} else {
			break;
		}
	}
	return items.filter((it) => !visible.has(it.key)).map((it) => it.key);
}

function sameKeys<T>(a: T[], b: T[]): boolean {
	return a.length === b.length && a.every((k, i) => k === b[i]);
}

=======
/**
 * 激活页签的轮廓：顶部两角圆、底部两角向外展开成凹形，与下方面板缝在一起。
 *
 * 为什么用 SVG 而不是拼盒子：底部的两个角是**凹**形（向内收的过渡），CSS 的
 * `border-radius` 只能画凸角；用伪元素拼会在 1px 描边处出现错位与叠影。
 * 几何由 `createConnectedTabOutlineGeometry` 给出，填充与描边共用一条路径，
 * 两侧不可能错开；描边再叠 `vector-effect`，缩放时线宽恒为 1px。
 */
>>>>>>> c5a5d87646 (feat(ui): 更新主题组件与基础控件)
function ActiveTabIndicator({ suppressLayoutAnimation }: { suppressLayoutAnimation: boolean }): JSX.Element {
	const indicatorRef = useRef<HTMLSpanElement>(null);
	const [tabWidth, setTabWidth] = useState(0);

	// 宽度必须在绘制前量到：拖动面板时指示器会暂时关掉动画，若这时把节点拆掉，
	// 宽度会回到 0，而 ResizeObserver 在尺寸不再变化时不一定再回调，轮廓就再也画不出来。
	useLayoutEffect(() => {
		const indicator = indicatorRef.current;
		if (!indicator) return;
		const updateWidth = (): void => {
			const nextWidth = indicator.offsetWidth;
			setTabWidth((current) => (current === nextWidth ? current : nextWidth));
		};
		updateWidth();
		if (typeof ResizeObserver === "undefined") return;
		const observer = new ResizeObserver(updateWidth);
		observer.observe(indicator);
		return () => observer.disconnect();
	}, []);

	const geometry = tabWidth > 0 ? createConnectedTabOutlineGeometry(tabWidth) : null;

<<<<<<< HEAD
	const content = (
		<>
			{/* 激活页签的轮廓延续内容卡片的描边，必须和卡片同一个分量（border-border/60），
			    否则上方的页签边比下方的卡片边亮，接缝处就断开了。 */}
			{geometry && (
				<svg
					viewBox={`0 0 ${geometry.width} ${geometry.height}`}
					aria-hidden
					className="absolute top-0 overflow-visible fill-card stroke-border/60 dark:fill-muted"
					data-connected-tab-outline
					shapeRendering="geometricPrecision"
					style={{
						height: geometry.height,
						left: -geometry.offsetX,
						width: geometry.width,
					}}
				>
					<path d={geometry.fillPath} stroke="none" />
					<path
						d={geometry.outlinePath}
						fill="none"
						strokeLinecap="square"
						strokeLinejoin="round"
						strokeWidth="1"
						vectorEffect="non-scaling-stroke"
					/>
				</svg>
			)}
		</>
	);
	// 页签按钮带 1px 透明边框，绝对定位默认贴的是 padding box；用负偏移拉回边框盒，
	// 否则轮廓整体下移 1px，下探量会多出一像素压到内容卡片上。
	const indicatorProps = {
		"aria-hidden": true,
		className: "pointer-events-none absolute -inset-x-px -top-px -bottom-px rounded-t-lg bg-panel",
		"data-active-tab-indicator": true,
	};

	// 切换页签时轮廓随新页签挂载，用 CSS 淡入；拖动面板宽度时不加动画，免得轮廓闪烁。
	return (
		<span
			ref={indicatorRef}
			{...indicatorProps}
			className={cn(
				indicatorProps.className,
				!suppressLayoutAnimation && "animate-in fade-in-0 duration-150 motion-reduce:animate-none",
			)}
		>
			{content}
								<TabInner icon={icon} label={label} badge={badge} active={active} />
							</button>
							{canRemove && (
								<button
									type="button"
									title={removeLabel}
									aria-label={`${removeLabel}: ${label}`}
									onPointerDown={(e) => e.stopPropagation()}
									onClick={(e) => {
										e.stopPropagation();
										onRemove(key);
									}}
									className="absolute right-1 top-1/2 z-20 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
								>
									<span className="icon-[mdi--close] h-3.5 w-3.5" />
								</button>
							)}
						</div>
					);
				})}
			</div>

			{/* 隐藏测量层：渲染全部页签（非激活样式）量自然宽度，供 recompute 计算容纳数量。 */}
			{responsive && (
				<div
					ref={measureRef}
					aria-hidden
					className="pointer-events-none absolute left-0 top-0 flex items-end opacity-0"
				>
					{renderItems.map(({ key, label, icon, badge, removable }) => (
						<div
							key={key}
							data-tabkey={key}
							className={cn(
								TAB_ITEM_CLASS,
								"max-w-[160px]",
								removable && onRemove != null && removeLabel != null ? "pr-6" : "pr-3",
							)}
						>
							<TabInner icon={icon} label={label} badge={badge} active={false} />
						</div>
					))}
				</div>
			)}
		</div>
	);
}
