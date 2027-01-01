// *-*-*-*-*-*-* 动画 *-*-*-*-*-*-*
// 控制游戏中的动画。目前主要包括面板的显示动画、清除动画，以及退出关卡的动画。
// 可以通过 AnimationManager 的 startLevelAnimation 等方法播放动画。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as common from "./common";
import type { Board, BoardLayout, BoardVolume } from "./board";
import type { ClueItem } from "./picross";
import type { MinecraftPicrossGame } from "./game";

// #region 动画参数
// 所有动画参数都是固定值，玩家只能通过 game.settings.enableAnimation 决定是否启用动画。

/** 玩家镜头淡入黑屏的时长。单位：游戏刻。 */
const CameraFadeInTime = 5;

/** 玩家镜头持续黑屏的时长，在黑屏时会传送玩家、设置玩家的镜头在面板正上方。单位：游戏刻。 */
const CameraFadeHoldTime = 10;

/** 玩家镜头淡出黑屏的时长。单位：游戏刻。 */
const CameraFadeOutTime = 5;

/** 开场与结束动画中，面板逐层显现或消除的时长。单位：游戏刻。 */
const CellAnimationTime = 20;

/** 开场动画中，面板显现后停留的时长。单位：游戏刻。 */
const HoldCellTime = 40;

/** 结束动画中，面板消除阶段的停留时长。单位：游戏刻。
 * @description 前 `CellAnimationTime` 游戏刻用于逐层消除，剩下的时间只是等着，
 * 所以这个值小于 `CellAnimationTime` 时会自动对齐后者。
 */
const HoldEraseTime = 75;

/** 结束动画中，图案显示后停留的时长。单位：游戏刻。 */
const HoldFigureTime = 160;

/** 俯视镜头的最大高度。 */
const CameraMaxHeight = 35;

/** 俯视镜头的最低高度。 */
const CameraMinHeight = 8;

// #endregion
// #region 动画类型定义

/** 播放动画所需的面板信息。 */
export interface AnimationTarget {
    /** 面板。 */
    readonly board: Board;

    /** 关卡名称（语言文件键名），用于结束动画的动作栏标题。 */
    readonly name: string | undefined;

    /** 通关图案的结构 ID。未指定时结束动画不展示图案。 */
    readonly figureStructureId: string | undefined;

    /** 是否跳过图案展示（例如超过 60 分钟超时）。 */
    readonly skipFigure?: boolean;
}

/** 代表在开场动画不同的时间点额外执行的函数。 */
interface StartAnimationAdditionalCallback {
    /** 场地加载后执行的函数。
     * @description 动画第 1 步：黑屏淡入后，加载场地，禁止玩家操作，镜头固定在面板上方。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onSceneLoaded?: () => void;

    /** 面板出现时执行的函数。
     * @description 动画第 2 步：黑屏淡出后，面板逐层出现。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onBoardAppear?: () => void;

    /** 动画结束时执行的函数。
     * @description 动画第 3 步：面板出现后，等待一段时间并恢复玩家操作。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onFinished?: () => void;
}

/** 代表在结束动画不同的时间点额外执行的函数。 */
interface FinishAnimationAdditionalCallback {
    /** 动画开始时执行的函数。
     * @description 动画第 1 步：黑屏淡入后，禁止玩家操作，镜头固定在格子区面板上方。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onStarted?: () => void;

    /** 面板擦除时执行的函数。
     * @description 动画第 2 步：黑屏淡出后，面板逐层擦除数字。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但会立刻擦除所有数字。
     */
    onBoardErase?: () => void;

    /** 图案展示时执行的函数。
     * @description 动画第 3 步：数字擦除完毕后，等待一段时间（默认值 4s）展示图案与关卡名。
     * @remarks 在关闭动画后，该动画仍将照常执行。
     */
    onFigureShowing?: () => void;

    /** 动画结束时执行的函数。
     * @description 动画第 4 步：图案与关卡名展示完毕后，等待一段时间（默认值 8s）动画结束。
     * @remarks 在关闭动画后，该动画仍将照常执行。
     */
    onFinished?: () => void;
}

/** 代表在离场动画不同的时间点额外执行的函数。 */
interface ExitAnimationAdditionalCallback {
    /** 场地加载后执行的函数。
     * @description 动画第 1 步：黑屏淡入后，加载场地，禁止玩家操作，镜头固定在面板上方。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onSceneLoaded?: () => void;

    /** 镜头淡出时执行的函数。
     * @description 动画第 2 步：黑屏淡出开始时，恢复玩家操作。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onFadeOut?: () => void;

    /** 动画结束时执行的函数。
     * @description 动画第 3 步：动画结束。
     * @remarks 在关闭动画后，该函数会在合适的时刻执行，但没有任何动画。
     */
    onFinished?: () => void;
}

// #endregion
// #region 动画

/** 动画管理器，存储地图中所需的所有动画，均可在此处取用以播放动画。 */
export class AnimationManager {
    constructor(game: MinecraftPicrossGame) {
        this.game = game;
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    // #region - 通用

    /** 当动画执行失败时执行的回调。 */
    private onFailed(level: AnimationTarget, cause: unknown) {
        minecraft.world.sendMessage(`§c关卡出错：${cause}`);
        level.board.operable = true;
        lib.PlayerUtils.unlockPlayers();
    }

    /** 按 z 轴坐标将方块分层，同一层的会一起出现或一起消失。 */
    private groupByZ<T extends { readonly location: minecraft.Vector3 }>(items: readonly T[]): Map<number, T[]> {
        const layers = new Map<number, T[]>();
        for (const item of items) {
            const layer = layers.get(item.location.z);
            if (layer === undefined) layers.set(item.location.z, [item]);
            else layer.push(item);
        }
        return layers;
    }

    /** 将给定的各步动画在特定的时间内播放完毕。 */
    private runSteps(level: AnimationTarget, steps: (() => void)[], targetTicks: number) {
        /** 动画的总帧数。 */
        const frames = steps.length;

        /** 动画的总时长。 */
        const ticks = Math.max(1, targetTicks);

        /** 动画播放的速率。 */
        const rate = frames / ticks;

        /** 本次动画实际已加载的帧。 */
        let loadedFrames = 0;

        lib.gameSystem.unsubscribeTimeline("runSteps");
        lib.gameSystem.subscribeTimeline("runSteps", time => {
            try {
                /** 本次加载应该显示到的帧（动画速率 x 时间）。 */
                const frameProgress = Math.min(frames, Math.round(rate * time)); // 防止越界

                // 将仍未加载的目标帧加载出来
                while (loadedFrames < frameProgress) {
                    steps[loadedFrames]?.(); // 此时应加载第 n 帧，这时 loadedFrames = n-1，这时它在帧函数数组中的索引刚好是 n-1
                    loadedFrames++;
                }
            } catch (cause) {
                this.onFailed(level, cause);
                return false;
            }

            // 所有帧都加载出来后，立刻终止运行
            if (loadedFrames >= frames) return false;
        });
    }

    /** 获取玩家在播放动画时的站立位置。 */
    private getStandingLocation(layout: BoardLayout): minecraft.Vector3 {
        return { x: layout.cellCenter.x + 0.5, y: layout.cellCenter.y + 1, z: layout.boardVolume.to.z + 1.5 };
    }

    /** 获取面板格子区的中心坐标。 */
    private getCellCenter(layout: BoardLayout): minecraft.Vector3 {
        return { x: layout.cellCenter.x + 0.5, y: layout.cellCenter.y, z: layout.cellCenter.z + 0.5 };
    }

    /** 获取整个面板的中心坐标。 */
    private getPanelCenter(layout: BoardLayout): minecraft.Vector3 {
        const panel = layout.panelVolume;
        // from 是起始方块坐标，to 是结束方块坐标，方块跨 [from, to + 1)，所以几何中心是 (from + to + 1) / 2
        return {
            x: (panel.from.x + panel.to.x + 1) / 2,
            y: layout.cellCenter.y,
            z: (panel.from.z + panel.to.z + 1) / 2,
        };
    }

    /** 获取播放动画时的镜头高度。镜头高度会随着传入面板的大小而动态变化。 */
    private getCameraHeight(center: minecraft.Vector3, volume: BoardVolume) {
        const halfSpan = Math.max(
            center.x - volume.from.x,
            volume.to.x + 1 - center.x,
            center.z - volume.from.z,
            volume.to.z + 1 - center.z,
        );
        /** 俯视镜头的高度系数。竖直视角约 70°，半幅高度 ≈ 0.7 × 高度，这里取 2 倍再加一点余量。 */
        const CameraFitFactor = 2;
        const fitted = Math.ceil(halfSpan * CameraFitFactor);
        return Math.min(CameraMaxHeight, Math.max(CameraMinHeight, fitted));
    }

    /** 设置玩家的镜头到给定面板布局的几何中心，并将玩家传送到面板的正下方。 */
    private setCamera(players: minecraft.Player[], layout: BoardLayout, center: minecraft.Vector3, volume: BoardVolume) {
        const cameraLocation = { ...center, y: center.y + this.getCameraHeight(center, volume) };
        players
            .filter(player => player.isValid)
            .forEach(player => {
                player.teleport(this.getStandingLocation(layout), { rotation: { x: 0, y: 180 } });
                player.camera.setCamera("minecraft:free", { location: cameraLocation, rotation: { x: 89.9, y: 180 } });
            });
    }

    /** 将指定玩家的镜头固定到整个面板（含线索区）正上方俯视，不传送玩家、不加过渡动画。 */
    setOverviewCamera(player: minecraft.Player, layout: BoardLayout) {
        if (!player.isValid) return;
        const center = this.getPanelCenter(layout);
        const cameraLocation = { ...center, y: center.y + this.getCameraHeight(center, layout.panelVolume) };
        player.camera.setCamera("minecraft:free", { location: cameraLocation, rotation: { x: 89.9, y: 180 } });
    }

    /** 对玩家的镜头进行淡入淡出操作。 */
    fadeCamera(players: minecraft.Player[] = lib.PlayerUtils.getAll()) {
        const fadeTime = {
            fadeInTime: CameraFadeInTime / 20,
            holdTime: CameraFadeHoldTime / 20,
            fadeOutTime: CameraFadeOutTime / 20,
        };
        players.filter(player => player.isValid).forEach(player => player.camera.fade({ fadeTime }));
    }

    // #endregion
    // #region - 场地加载

    /** 生成面板布局的渲染动画。 */
    private createRenderSteps(layout: BoardLayout): (() => void)[] {
        const steps: (() => void)[] = [];

        // 列线索先按层出现：从面板最上边一路扫到面板顶边
        const clueLayers = this.groupByZ(layout.columnClues);
        for (const z of [...clueLayers.keys()].sort((left, right) => left - right)) {
            const layer = clueLayers.get(z);
            steps.push(() => {
                if (layer === undefined) return;
                for (const clue of layer) this.placeNumber(clue.location, clue.value);
            });
        }

        // 接着逐行铺面板，行线索和锁定格跟着所在行一起出现
        for (const volume of layout.boardRowVolumes) {
            steps.push(() => {
                lib.BlockUtils.fill({ id: common.CellBlockId, from: volume.from, to: volume.to }, {});
                for (const clue of layout.rowClues) {
                    if (clue.row === volume.row) this.placeNumber(clue.location, clue.value);
                }
                for (const location of layout.locked) {
                    if (location.z === volume.from.z) lib.BlockUtils.set({ id: common.CellLockedBlockId, location });
                }
            });
        }

        return steps;
    }

    /** 立刻渲染完成面板布局。 */
    private renderInstantly(layout: BoardLayout) {
        lib.BlockUtils.fill({ id: common.CellBlockId, from: layout.boardVolume.from, to: layout.boardVolume.to }, {});

        for (const clue of layout.rowClues) this.placeNumber(clue.location, clue.value);
        for (const clue of layout.columnClues) this.placeNumber(clue.location, clue.value);

        for (const location of layout.locked) lib.BlockUtils.set({ id: common.CellLockedBlockId, location });
    }

    /** 在面板上放一个线索方块。朝向统一为北。 */
    private placeNumber(location: minecraft.Vector3, value: ClueItem) {
        // 间隔线索写成 `g<数字>`，对应间隔线索方块
        const matched = typeof value === "string" ? /^g(\d+)$/.exec(value) : null;
        const number = typeof value === "string" ? (matched === null ? NaN : Number(matched[1])) : value;

        // 如果越界，直接终止
        if (!Number.isInteger(number) || number < 0 || number > 30) return;

        const blockPrefix = matched === null ? "picross:clue_block_" : "picross:gap_clue_block_";
        lib.BlockUtils.set({ id: `${blockPrefix}${number}`, location, states: { "minecraft:cardinal_direction": "north" } });
    }

    // #endregion
    // #region - 场地擦除

    /** 生成面板布局的擦除动画。 */
    private createEraseSteps(layout: BoardLayout) {
        const steps: (() => void)[] = [];

        // 线索按 z 收拢，同一层的列线索和行线索会一起消失
        const clueLayers = this.groupByZ([...layout.rowClues, ...layout.columnClues]);

        const boardTop = layout.boardVolume.from.z;
        const boardBottom = layout.boardVolume.to.z;

        // 从最上面一层线索开始扫
        let top = boardTop;
        for (const z of clueLayers.keys()) top = Math.min(top, z);

        for (let z = top; z <= boardBottom; z++) {
            const clues = clueLayers.get(z);
            const rowRect = layout.boardRowVolumes[z - boardTop];

            steps.push(() => {
                // 这一层的线索方块清成空气
                if (clues !== undefined) {
                    for (const clue of clues) lib.BlockUtils.set({ id: "minecraft:air", location: clue.location });
                }

                // 面板行：把标记格和锁定格还原成普通格子，已挖开的空气保持不动
                if (rowRect === undefined) return;
                for (let x = rowRect.from.x; x <= rowRect.to.x; x++) {
                    const location = { x, y: rowRect.from.y, z: rowRect.from.z };
                    const block = lib.BlockUtils.get(location);
                    if (block === undefined) continue;
                    if (block.typeId === common.CellMarkedBlockId || block.typeId === common.CellLockedBlockId) {
                        lib.BlockUtils.set({ location, id: common.CellBlockId });
                    }
                }
            });
        }

        return steps;
    }

    // #endregion
    // #region - 播放动画

    /** 播放开场动画。可引入`additionalCallback`以在不同的关键帧执行函数。 */
    startLevelAnimation(level: AnimationTarget, additionalCallback?: StartAnimationAdditionalCallback) {
        const layout = level.board.layout;
        const theme = this.game.themeManager.current;

        // ===== 关闭动画时 =====
        if (!this.game.settings.enableAnimation) {
            theme.load().then(
                () => {
                    // --- Step 1：场地加载完毕 ---
                    additionalCallback?.onSceneLoaded?.();

                    // --- Step 2：开始出现面板 ---
                    additionalCallback?.onBoardAppear?.();
                    this.renderInstantly(layout);

                    // --- Step 3：动画结束 ---
                    level.board.operable = true;
                    additionalCallback?.onFinished?.();
                },
                cause => {
                    this.onFailed(level, cause);
                    return false;
                },
            );
            return;
        }

        // ===== 开启动画时 =====

        /** Step 1：黑屏淡入的时间点。 */
        const step1Tick = CameraFadeInTime;

        /** Step 2：黑屏淡出的时间点（step1 + hold + fadeout）。 */
        const step2Tick = step1Tick + CameraFadeHoldTime + CameraFadeOutTime;

        /** 加载面板所需的时间。 */
        const boardTicks = CellAnimationTime;

        /** Step 3：加载完毕的时间点（step2 + showCell）。 */
        const step3Tick = step2Tick + boardTicks + HoldCellTime;

        this.fadeCamera();
        lib.gameSystem.unsubscribeTimeline("startAnimation");
        lib.gameSystem.subscribeTimeline("startAnimation", time => {
            try {
                // --- Step 1：场地加载完毕 ---
                if (time === step1Tick) {
                    theme.load().then(() => additionalCallback?.onSceneLoaded?.());
                    this.setCamera(lib.PlayerUtils.getAll(), layout, this.getPanelCenter(layout), layout.panelVolume);
                    lib.PlayerUtils.lockPlayers();
                }

                // --- Step 2：开始出现面板 ---
                else if (time === step2Tick) {
                    additionalCallback?.onBoardAppear?.();
                    this.runSteps(level, this.createRenderSteps(layout), boardTicks);
                }

                // --- Step 3：动画结束 ---
                else if (time >= step3Tick) {
                    lib.PlayerUtils.unlockPlayers();
                    level.board.operable = true;
                    additionalCallback?.onFinished?.();
                    return false;
                }
            } catch (cause) {
                this.onFailed(level, cause);
                additionalCallback?.onFinished?.();
                return false;
            }
        });
    }

    /** 播放关卡结束动画。可引入`additionalCallback`以在不同的关键帧执行函数。 */
    finishLevelAnimation(level: AnimationTarget, additionalCallback?: FinishAnimationAdditionalCallback) {
        // 清理可能残留的结束动画时间线与事件
        lib.gameSystem.unsubscribeTimelines(
            "finishAnimation",
            "finishWaitReveal",
            "finishWaitRevealHint",
            "finishAnimationShowActionbar",
            "finishHoldFigure",
        );
        lib.gameSystem.unsubscribeEvent("finishWaitRevealInput");

        const layout = level.board.layout;
        const animationEnabled = this.game.settings.enableAnimation;

        /** Step 1：动画开始，黑屏淡入的时间点。 */
        const step1Tick = CameraFadeInTime;

        /** Step 2：擦除数字的时间点（step1 + hold + fadeout，与音乐节拍对齐）。 */
        const step2Tick = step1Tick + CameraFadeHoldTime + CameraFadeOutTime;

        // 相机黑屏
        if (animationEnabled) this.fadeCamera();

        // 播放音乐
        lib.PlayerUtils.getAll().forEach(player => player.playMusic("finish", { loop: true }));

        // --- 阶段 1 & 2：黑屏切镜头 + 擦除数字 ---
        lib.gameSystem.subscribeTimeline("finishAnimation", time => {
            try {
                // Step 1：动画开始
                if (time === step1Tick) {
                    additionalCallback?.onStarted?.();
                    level.board.operable = false;
                    if (animationEnabled) {
                        this.setCamera(lib.PlayerUtils.getAll(), layout, this.getCellCenter(layout), layout.boardVolume);
                        lib.PlayerUtils.lockPlayers();
                    }
                }

                // Step 2：擦除数字，并转入阶段 3（等待展示图案）
                if (time === step2Tick) {
                    additionalCallback?.onBoardErase?.();
                    if (animationEnabled) {
                        this.runSteps(level, this.createEraseSteps(layout), CellAnimationTime);
                    } else {
                        for (const step of this.createEraseSteps(layout)) step();
                    }
                    this.waitBeforeShowFigure(level, animationEnabled, additionalCallback);
                    return false;
                }
            } catch (cause) {
                this.onFailed(level, cause);
                additionalCallback?.onFinished?.();
                return false;
            }
        });
    }

    /** 结束动画阶段 3：数字擦除后等待展示图案（自动卡点等待，或等待玩家手动跳跃/潜行）。 */
    private waitBeforeShowFigure(
        level: AnimationTarget,
        animationEnabled: boolean,
        additionalCallback?: FinishAnimationAdditionalCallback,
    ) {
        // 开启自动展示图案，或本次通关跳过图案展示：保持固定时长以对齐音乐节拍
        if (this.game.settings.autoShowFigure || level.skipFigure) {
            lib.gameSystem.subscribeTimeline("finishWaitReveal", time => {
                if (time < HoldEraseTime) return;
                try {
                    if (level.skipFigure) {
                        this.playTimeoutPhase(level, additionalCallback);
                        return false;
                    }
                    this.playShowFigurePhase(level, additionalCallback);
                } catch (cause) {
                    this.onFailed(level, cause);
                    additionalCallback?.onFinished?.();
                }
                return false;
            });
            return;
        }

        // 关闭自动展示图案：先等面板数字擦除完毕，再开放跳跃/潜行并等待玩家手动触发
        const startWaitingInput = () => {
            try {
                if (animationEnabled) lib.PlayerUtils.allowJumpAndSneak();

                // 记录每位玩家最近一次站在地面上的游戏刻。
                // 基岩版在 playerButtonInput(Jump) 触发前，物理引擎可能已先让玩家离地导致 isOnGround 变为 false，
                // 因此按跳跃时允许 2 tick 内的刚离地宽限（同时排除飞行状态）。
                const lastGroundedTick = new Map<string, number>();
                const recordGrounded = () => {
                    const tick = minecraft.system.currentTick;
                    for (const player of lib.PlayerUtils.getAll()) {
                        if (player.isValid && player.isOnGround && !player.isFlying) {
                            lastGroundedTick.set(player.id, tick);
                        }
                    }
                };
                const showPrompt = () => {
                    lib.PlayerUtils.getAll()
                        .filter(player => player.isValid)
                        .forEach(player => player.onScreenDisplay.setActionBar({ translate: "actionbar.showFigure.needAction" }));
                };

                recordGrounded();
                showPrompt();
                lib.gameSystem.subscribeTimeline("finishWaitRevealHint", time => {
                    recordGrounded();
                    if (time % 20 === 0) showPrompt();
                });

                // 监听边沿按下事件，避免玩家提前长按导致误触发；要求玩家站在地面上，多人模式下任意玩家触发即可
                lib.gameSystem.subscribeEvent("finishWaitRevealInput", minecraft.world.afterEvents.playerButtonInput, event => {
                    if (event.newButtonState !== minecraft.ButtonState.Pressed) return;
                    if (event.button !== minecraft.InputButton.Jump && event.button !== minecraft.InputButton.Sneak) return;

                    const { player } = event;
                    if (!player.isValid || player.isFlying) return;

                    const groundedNow = player.isOnGround;
                    const lastGrounded = lastGroundedTick.get(player.id);
                    const groundedForJump =
                        event.button === minecraft.InputButton.Jump &&
                        lastGrounded !== undefined &&
                        minecraft.system.currentTick - lastGrounded <= 2;
                    if (!groundedNow && !groundedForJump) return;

                    lib.gameSystem.unsubscribeTimeline("finishWaitRevealHint");
                    if (animationEnabled) lib.PlayerUtils.lockPlayers();
                    try {
                        this.playShowFigurePhase(level, additionalCallback);
                    } catch (cause) {
                        this.onFailed(level, cause);
                        additionalCallback?.onFinished?.();
                    }
                    return false;
                });
            } catch (cause) {
                this.onFailed(level, cause);
                additionalCallback?.onFinished?.();
            }
        };

        if (!animationEnabled) {
            startWaitingInput();
            return;
        }

        lib.gameSystem.subscribeTimeline("finishWaitReveal", time => {
            if (time < CellAnimationTime) return;
            startWaitingInput();
            return false;
        });
    }

    /** 结束动画阶段 4：加载通关图案、刷新关卡名动作栏并停留展示。 */
    private playShowFigurePhase(level: AnimationTarget, additionalCallback?: FinishAnimationAdditionalCallback) {
        additionalCallback?.onFigureShowing?.();

        // 加载通关图案
        const structureId = level.figureStructureId;
        if (structureId) lib.StructureUtils.placeAsync(structureId, level.board.layout.startLocation);

        // 显示动作栏标题，并播放音乐
        lib.PlayerUtils.getAll()
            .filter(player => player.isValid)
            .forEach(player => {
                player.onScreenDisplay.setActionBar({ translate: level.name });
                player.playMusic("show_picture", { loop: false });
            });

        // 由于动作栏标题至多展示约 3 秒且不能添加空字符串以终止，需持续刷新直到结束前 3 秒
        lib.gameSystem.subscribeTimeline("finishAnimationShowActionbar", time => {
            if (time > HoldFigureTime - 60) return false;
            lib.PlayerUtils.getAll()
                .filter(player => player.isValid)
                .forEach(player => player.onScreenDisplay.setActionBar({ translate: level.name }));
        });

        // 停留展示完毕后回调 onFinished
        lib.gameSystem.subscribeTimeline("finishHoldFigure", time => {
            if (time < HoldFigureTime) return;
            try {
                additionalCallback?.onFinished?.();
            } catch (cause) {
                this.onFailed(level, cause);
            }
            return false;
        });
    }

    /** 结束动画阶段 4（超时分支）：提示玩家超时、播放超时音乐，并等待 8 秒后退出。 */
    private playTimeoutPhase(level: AnimationTarget, additionalCallback?: FinishAnimationAdditionalCallback) {
        lib.PlayerUtils.broadcast({
            message: { translate: "chat.finish.timeout" },
        });
        lib.PlayerUtils.getAll()
            .filter(player => player.isValid)
            .forEach(player => player.playMusic("time_out", { loop: false }));

        lib.gameSystem.subscribeTimeline("finishHoldFigure", time => {
            if (time < HoldFigureTime) return;
            try {
                additionalCallback?.onFinished?.();
            } catch (cause) {
                this.onFailed(level, cause);
            }
            return false;
        });
    }

    /** 播放离场动画。 */
    exitLevelAnimation(level: AnimationTarget, additionalCallback?: ExitAnimationAdditionalCallback) {
        // ===== 关闭动画时 =====

        // 直接重置场地并解锁玩家
        if (!this.game.settings.enableAnimation) {
            additionalCallback?.onSceneLoaded?.();
            additionalCallback?.onFadeOut?.();
            additionalCallback?.onFinished?.();
            return;
        }

        // ===== 开启动画时 =====

        // 初始化变量
        const step1Tick = CameraFadeInTime;
        const step2Tick = step1Tick + CameraFadeHoldTime;
        const step3Tick = step2Tick + CameraFadeOutTime;

        // 开始时，锁定玩家并黑屏淡入
        lib.PlayerUtils.lockPlayers();
        this.fadeCamera();
        lib.gameSystem.unsubscribeTimeline("exitAnimation");
        lib.gameSystem.subscribeTimeline("exitAnimation", time => {
            try {
                // 淡入结束后，立刻解锁玩家并加载场地，然后终止时间线
                if (time === step1Tick) {
                    this.game.themeManager.current.load().then(() => additionalCallback?.onSceneLoaded?.());
                } else if (time === step2Tick) {
                    lib.PlayerUtils.unlockPlayers();
                    additionalCallback?.onFadeOut?.();
                } else if (time >= step3Tick) {
                    additionalCallback?.onFinished?.();
                    return false;
                }
            } catch (cause) {
                this.onFailed(level, cause);
                additionalCallback?.onFinished?.();
                return false;
            }
        });
    }

    // #endregion
}

// #endregion
