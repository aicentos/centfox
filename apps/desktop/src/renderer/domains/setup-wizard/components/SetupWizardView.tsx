import { WindowControls } from "@shared/app-shell/window-controls";
import { cn } from "@shared/lib/utils";
import { Button } from "@centfox-org/ui/button";
import type { SetupWizardModel } from "../hooks/useSetupWizard";
import type { SetupWizardStepId } from "../steps";
import { CloudLoginStep } from "@shared/components/cloud-slots";
import { SetupWizardStepper } from "./SetupWizardStepper";
import { AicentosStep } from "./steps/AicentosStep";
import { DefaultModelStep } from "./steps/DefaultModelStep";
import { FirstMessageStep } from "./steps/FirstMessageStep";
import { ExecutionModeStep } from "./steps/ExecutionModeStep";
import { LanguageAppearanceStep } from "./steps/LanguageAppearanceStep";
import { PermissionsStep } from "./steps/PermissionsStep";
import { SessionGroupingStep } from "./steps/SessionGroupingStep";
import { WelcomeStep } from "./steps/WelcomeStep";

function StepBody({
	onComplete,
	onLoginSuccess,
	step,
}: {
	onComplete: () => void;
	onLoginSuccess: () => void;
	step: SetupWizardStepId;
}): JSX.Element {
	switch (step) {
		case "permissions":
			return <PermissionsStep />;
		case "languageAppearance":
			return <LanguageAppearanceStep />;
		case "login":
			// lite 构建下 steps 列表不含 login，此分支不可达（槽位渲染 null 兜底）
			return <CloudLoginStep onSuccess={onLoginSuccess} />;
		case "aicentos":
			return <AicentosStep />;
		case "defaultModel":
			return <DefaultModelStep />;
		case "firstMessage":
			return <FirstMessageStep onComplete={onComplete} />;
		case "executionMode":
			return <ExecutionModeStep />;
		case "sessionGrouping":
			return <SessionGroupingStep />;
		case "welcome":
			return <WelcomeStep />;
	}
}

export function SetupWizardView({ model }: { model: SetupWizardModel }): JSX.Element | null {
	if (!model.open) return null;

	const { actions, currentStep, direction, isFirst, isLast, labels, stepIndex, steps } = model;

	return (
		<div className="fixed inset-0 z-[100] flex flex-col bg-background text-foreground">
			{/* 整条可拖拽，右上角 Skip。引导页盖住了页头，Windows / Linux 的窗口按钮要在这里另放一份，
			    否则没走完引导就无法关闭应用；macOS 用系统红绿灯，WindowControls 不渲染。 */}
			<div className="relative flex h-12 shrink-0 items-center justify-end gap-2 px-4 [-webkit-app-region:drag]">
				<Button
					variant="ghost"
					size="sm"
					className="relative z-10 [-webkit-app-region:no-drag] text-muted-foreground"
					onClick={actions.skip}
				>
					{labels.skip}
				</Button>
				<WindowControls className="[-webkit-app-region:no-drag]" />
			</div>

			<div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
				<div className={cn("mx-auto flex min-h-full w-full flex-col px-8 py-8", currentStep === "aicentos" ? "max-w-[920px]" : "max-w-[600px] justify-center")}>
					<div key={currentStep} data-direction={direction} className="setup-wizard-step">
						<StepBody step={currentStep} onLoginSuccess={actions.next} onComplete={actions.complete} />
					</div>
				</div>
			</div>

			{/* 底栏不随换步重建：焦点留在「下一步」上，可以一路回车走完。 */}
			<div className="mx-auto grid w-full max-w-[600px] shrink-0 grid-cols-[1fr_auto_1fr] items-center gap-3 px-8 pt-4 pb-8">
				<div>
					<Button
						variant="ghost"
						disabled={isFirst}
						onClick={actions.back}
						aria-label={labels.back}
						className="-ml-2.5 gap-1.5 text-muted-foreground hover:text-foreground disabled:opacity-0"
					>
						<span className="icon-[solar--alt-arrow-left-linear] size-4" />
						<span className="max-[520px]:hidden">{labels.back}</span>
					</Button>
				</div>
				<SetupWizardStepper
					labels={labels.steps}
					onSelect={actions.goTo}
					progressLabel={labels.progress}
					stepIndex={stepIndex}
					steps={steps}
				/>
				<div className="flex justify-end">
					<Button className="h-9 rounded-full px-5" onClick={isLast ? actions.complete : actions.next}>
						{isLast ? labels.getStarted : labels.next}
					</Button>
				</div>
			</div>
			<label className="flex shrink-0 cursor-pointer items-center justify-center gap-2 pb-2 text-[12px] text-muted-foreground">
				<input type="checkbox" checked={model.dontShowAgain} onChange={(event) => actions.setDontShowAgain(event.target.checked)} className="h-3.5 w-3.5 accent-primary" />
				{labels.dontShowAgain}
			</label>
		</div>
	);
}
