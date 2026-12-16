import { ExternalLink, Icon } from "../app/ui";
import { useTr } from "../app/i18n";
import "./home-pairing.css";

/* 首页「手机扫码连电脑」直达区：二维码指向 Web 版配对入口 app.centfox.aicentos.com，
 * 手机扫码即进配对界面，不必先装移动端 App；桌面端连接码 / 一键授权的口径与
 * docs 指南 centfox-web-remote-control 一致。专属样式在 home-pairing.css。 */

export const PAIRING_WEB_URL = "https://app.centfox.aicentos.com";

const PAIRING_STEPS = [
	{
		title: "手机扫码打开 Web 端",
		desc: "用手机相机扫二维码，打开 app.centfox.aicentos.com，进入配对界面。",
	},
	{
		title: "桌面端拿到连接码",
		desc: "电脑上打开 Centfox「设置 → 远程连接」，生成连接码，或一键授权链接。",
	},
	{
		title: "输入连接码完成配对",
		desc: "在手机上输入连接码；会话列表出现，就说明已经连上这台电脑。",
	},
];

export function Pairing() {
	const t = useTr();
	return (
		<section className="band band--tight" data-section="pairing">
			<div className="wrap pairing">
				<div className="pairing__copy reveal">
					<p className="eyebrow">{t("手机扫码连电脑")}</p>
					<h2 className="display display--md">{t("扫一下，手机接着操控这台电脑。")}</h2>
					<p className="lede">
						{t("不用装 App：手机扫码打开 Centfox Web，输入桌面端的连接码，就能看会话、发指令、操作远程桌面。")}
					</p>
					<ol className="pairing__steps">
						{PAIRING_STEPS.map((step, index) => (
							<li className="pairing__step" key={step.title}>
								<span className="pairing__num" aria-hidden="true">
									{index + 1}
								</span>
								<span className="pairing__step-text">
									<strong>{t(step.title)}</strong>
									<span>{t(step.desc)}</span>
								</span>
							</li>
						))}
					</ol>
					<p className="pairing__note">
						{t("桌面端需保持运行、电脑不要休眠；连接码只交给自己的手机，不要截图外发。")}
					</p>
				</div>

				<div className="pairing__card reveal">
					<img
						className="pairing__qr"
						src="/qr-app.svg"
						width="220"
						height="220"
						alt={t("指向 app.centfox.aicentos.com 的二维码")}
					/>
					<p className="pairing__caption">{t("手机扫码打开")}</p>
					<p className="pairing__host">app.centfox.aicentos.com</p>
					<ExternalLink href={PAIRING_WEB_URL} className="btn btn--ghost pairing__open">
						<span>{t("已在手机上？直接打开配对")}</span>
						<Icon.Arrow size={14} />
					</ExternalLink>
				</div>
			</div>
		</section>
	);
}
