// *-*-*-*-*-*-* 关卡动画 *-*-*-*-*-*-*
// 控制游戏关卡的动画。主要负责面板的显示动画、清除动画，以及退出关卡的动画。
// 可以通过 LevelAnimation 的 play*Animation 方法以播放动画。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as common from "./common";
import type { Board, BoardLayout, BoardVolume } from "./board";
import type { ClueItem } from "./picross";
import type { MinecraftPicrossGame } from "./game";

// #region 动画设置

export interface AnimationSettings {
    /** 是否启用动画。关闭后开场直接铺盘，退场直接重置场地。 */
    enabled: boolean;

    /** 玩家镜头淡入黑屏的时长。单位：游戏刻。 */
    playerCameraFadeInTime: number;

    /** 玩家镜头持续黑屏的时长，在黑屏时会传送玩家、设置玩家的镜头在面板正上方。单位：游戏刻。 */
    playerCameraHoldTime: number;

    /** 玩家镜头淡出黑屏的时长。单位：游戏刻。 */
    playerCameraFadeOutTime: number;

    /** 开场与结束动画中，面板逐层显现或消除的时长。单位：游戏刻。 */
    showCellAnimationTime: number;

    /** 开场动画中，面板显现后停留的时长。单位：游戏刻。 */
    holdCellTime: number;

    /** 结束动画中，面板消除阶段的停留时长。单位：游戏刻。
     * @description 前 `showCellAnimationTime` 游戏刻用于逐层消除，剩下的时间只是等着，
     * 所以这个值小于 `showCellAnimationTime` 时会自动对齐后者。
     */
    holdEraseTime: number;

    /** 结束动画中，图案显示后停留的时长。单位：游戏刻。 */
    holdFigureTime: number;

    /** 俯视镜头的最大高度。 */
    cameraMaxHeight: number;

    /** 俯视镜头的最低高度。 */
    cameraMinHeight: number;
}

/** 动画设置的默认值。教程等需要固定节奏的地方会绕过玩家的设置直接使用它。 */
export const defaultAnimationSettings: AnimationSettings = {
    enabled: true,
    playerCameraFadeInTime: 5,
    playerCameraHoldTime: 10,
    playerCameraFadeOutTime: 5,
    showCellAnimationTime: 20,
    holdCellTime: 40,
    holdEraseTime: 75,
    holdFigureTime: 160,
    cameraMaxHeight: 35,
    cameraMinHeight: 8,
};

/** 当前使用的设置。 */
export const animationSettings: AnimationSettings = { ...defaultAnimationSettings };

// #endregion
// #region 动画类型定义

/** 播放动画所需的面板信息。 */
export interface AnimationTarget {
    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 面板。 */
    readonly board: Board;

    /** 关卡名称（语言文件键名），用于结束动画的动作栏标题。 */
    readonly name: string | undefined;

    /** 通关图案的结构 ID。未指定时结束动画不展示图案。 */
    readonly figureStructureId: string | undefined;

    /** 是否跳过图案展示（例如自动纠正模式超时）。 */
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

/** 关卡动画的工具集，可以通过 play*Animation 方法播放动画。 */
export class LevelAnimation {
    // #region - 通用

    /** 当动画执行失败时执行的回调。 */
    private static onFailed(level: AnimationTarget, cause: unknown) {
        minecraft.world.sendMessage(`§c关卡出错：${cause}`);
        level.board.operable = true;
        lib.PlayerUtils.unlockPlayers();
    }

    /** 按 z 轴坐标将方块分层，同一层的会一起出现或一起消失。 */
    private static groupByZ<T extends { readonly location: minecraft.Vector3 }>(items: readonly T[]): Map<number, T[]> {
        const layers = new Map<number, T[]>();
        for (const item of items) {
            const layer = layers.get(item.location.z);
            if (layer === undefined) layers.set(item.location.z, [item]);
            else layer.push(item);
        }
        return layers;
    }

    /** 将给定的各步动画在特定的时间内播放完毕。 */
    private static runSteps(level: AnimationTarget, steps: (() => void)[], targetTicks: number) {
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
    private static getStandingLocation(layout: BoardLayout): minecraft.Vector3 {
        return { x: layout.cellCenter.x + 0.5, y: layout.cellCenter.y + 1, z: layout.boardVolume.to.z + 1.5 };
    }

    /** 获取面板格子区的中心坐标。 */
    private static getCellCenter(layout: BoardLayout): minecraft.Vector3 {
        return { x: layout.cellCenter.x + 0.5, y: layout.cellCenter.y, z: layout.cellCenter.z + 0.5 };
    }

    /** 获取整个面板的中心坐标。 */
    private static getPanelCenter(layout: BoardLayout): minecraft.Vector3 {
        const panel = layout.panelVolume;
        // from 是起始方块坐标，to 是结束方块坐标，方块跨 [from, to + 1)，所以几何中心是 (from + to + 1) / 2
        return {
            x: (panel.from.x + panel.to.x + 1) / 2,
            y: layout.cellCenter.y,
            z: (panel.from.z + panel.to.z + 1) / 2,
        };
    }

    /** 获取播放动画时的镜头高度。镜头高度会随着传入面板的大小而动态变化。 */
    private static getCameraHeight(center: minecraft.Vector3, volume: BoardVolume, animation: AnimationSettings) {
        const halfSpan = Math.max(
            center.x - volume.from.x,
            volume.to.x + 1 - center.x,
            center.z - volume.from.z,
            volume.to.z + 1 - center.z,
        );
        /** 俯视镜头的高度系数。竖直视角约 70°，半幅高度 ≈ 0.7 × 高度，这里取 2 倍再加一点余量。 */
        const CameraFitFactor = 2;
        const fitted = Math.ceil(halfSpan * CameraFitFactor);
        return Math.min(animation.cameraMaxHeight, Math.max(animation.cameraMinHeight, fitted));
    }

    /** 设置玩家的镜头到给定面板布局的几何中心，并将玩家传送到面板的正下方。 */
    private static setCamera(
        players: minecraft.Player[],
        layout: BoardLayout,
        center: minecraft.Vector3,
        volume: BoardVolume,
        animation: AnimationSettings,
    ) {
        const cameraLocation = { ...center, y: center.y + this.getCameraHeight(center, volume, animation) };
        players.forEach(player => {
            player.teleport(this.getStandingLocation(layout), { rotation: { x: 0, y: 180 } });
            player.camera.setCamera("minecraft:free", { location: cameraLocation, rotation: { x: 89.9, y: 180 } });
        });
    }

    /** 对玩家的镜头进行淡入淡出操作。 */
    private static fadeCamera(players: minecraft.Player[], animation: AnimationSettings) {
        const fadeTime = {
            fadeInTime: animation.playerCameraFadeInTime / 20,
            holdTime: animation.playerCameraHoldTime / 20,
            fadeOutTime: animation.playerCameraFadeOutTime / 20,
        };
        players.forEach(player => player.camera.fade({ fadeTime }));
    }

    // #endregion
    // #region - 场地加载

    /** 生成面板布局的渲染动画。 */
    private static createRenderSteps(layout: BoardLayout): (() => void)[] {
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
    private static renderInstantly(layout: BoardLayout) {
        lib.BlockUtils.fill({ id: common.CellBlockId, from: layout.boardVolume.from, to: layout.boardVolume.to }, {});

        for (const clue of layout.rowClues) this.placeNumber(clue.location, clue.value);
        for (const clue of layout.columnClues) this.placeNumber(clue.location, clue.value);

        for (const location of layout.locked) lib.BlockUtils.set({ id: common.CellLockedBlockId, location });
    }

    /** 在面板上放一个线索方块。朝向统一为北。 */
    private static placeNumber(location: minecraft.Vector3, value: ClueItem) {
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
    private static createEraseSteps(layout: BoardLayout) {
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

    /** 播放开场动画。可引入`additionalCallback`以在不同的关键帧执行函数。
     * @param animation 动画时长。默认使用玩家设置。
     */
    static playStartAnimation(
        level: AnimationTarget,
        additionalCallback?: StartAnimationAdditionalCallback,
        animation: AnimationSettings = animationSettings,
    ) {
        const layout = level.board.layout;
        const players = lib.PlayerUtils.getAll();
        const theme = level.game.themeManager.current;

        // ===== 关闭动画时 =====
        if (!animation.enabled) {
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
        const step1Tick = animation.playerCameraFadeInTime;

        /** Step 2：黑屏淡出的时间点（step1 + hold + fadeout）。 */
        const step2Tick = step1Tick + animation.playerCameraHoldTime + animation.playerCameraFadeOutTime;

        /** 加载面板所需的时间。 */
        const boardTicks = animation.showCellAnimationTime;

        /** Step 3：加载完毕的时间点（step2 + showCell）。 */
        const step3Tick = step2Tick + boardTicks + animation.holdCellTime;

        this.fadeCamera(players, animation);
        lib.gameSystem.unsubscribeTimeline("startAnimation");
        lib.gameSystem.subscribeTimeline("startAnimation", time => {
            try {
                // --- Step 1：场地加载完毕 ---
                if (time === step1Tick) {
                    theme.load().then(() => additionalCallback?.onSceneLoaded?.());
                    this.setCamera(players, layout, this.getPanelCenter(layout), layout.panelVolume, animation);
                    lib.PlayerUtils.lockPlayers(players);
                }

                // --- Step 2：开始出现面板 ---
                else if (time === step2Tick) {
                    additionalCallback?.onBoardAppear?.();
                    this.runSteps(level, this.createRenderSteps(layout), boardTicks);
                }

                // --- Step 3：动画结束 ---
                else if (time >= step3Tick) {
                    lib.PlayerUtils.unlockPlayers(players);
                    level.board.operable = true;
                    additionalCallback?.onFinished?.();
                    return false;
                }
            } catch (cause) {
                this.onFailed(level, cause);
                return false;
            }
        });
    }

    /** 播放关卡结束动画。可引入`additionalCallback`以在不同的关键帧执行函数。
     * @param animation 动画时长。默认使用玩家设置。
     */
    static playFinishAnimation(
        level: AnimationTarget,
        additionalCallback?: FinishAnimationAdditionalCallback,
        animation: AnimationSettings = animationSettings,
    ) {
        // ===== 变量准备 =====

        const layout = level.board.layout;
        const players = lib.PlayerUtils.getAll();
        /** 在动作栏标题展示关卡名称。
         * @remarks 由于动作栏标题至多展示约 3 秒且不能添加空字符串以终止，故而需要使用此方法。
         */
        const showFigureName = () => {
            lib.gameSystem.subscribeTimeline("finishAnimationShowActionbar", time => {
                if (time > animation.holdFigureTime - 60) return false;
                players.forEach(player => player.onScreenDisplay.setActionBar({ translate: level.name }));
            });
        };
        const animationEnabled = animation.enabled;

        /** Step 1：动画开始，黑屏淡入的时间点。关闭动画时在首刻执行。 */
        const step1Tick = animation.playerCameraFadeInTime;

        /** Step 2：擦除数字的时间点（step1 + hold + fadeout）。关闭动画时在首刻执行。 */
        const step2Tick = step1Tick + animation.playerCameraHoldTime + animation.playerCameraFadeOutTime;

        /** Step 3：显示图案的时间点（step2 + holdErase）。 */
        const step3Tick = step2Tick + animation.holdEraseTime;

        /** Step 4：结束的时间点（step3 + holdFigure）。 */
        const step4Tick = step3Tick + animation.holdFigureTime;

        // ===== 播放动画 =====

        // 相机黑屏
        if (animationEnabled) this.fadeCamera(players, animation);

        // 播放音乐
        lib.PlayerUtils.getAll().forEach(player => player.playMusic("finish", { loop: true }));

        lib.gameSystem.subscribeTimeline("finishAnimation", time => {
            try {
                // --- Step 1：动画开始 ---
                if (time === step1Tick) {
                    additionalCallback?.onStarted?.();
                    level.board.operable = false;
                    if (animationEnabled) {
                        this.setCamera(players, layout, this.getCellCenter(layout), layout.boardVolume, animation);
                        lib.PlayerUtils.lockPlayers(players);
                    }
                }

                // --- Step 2：擦除数字 ---
                if (time === step2Tick) {
                    additionalCallback?.onBoardErase?.();
                    if (animationEnabled) {
                        this.runSteps(level, this.createEraseSteps(layout), animation.showCellAnimationTime); // 以和显示面板同样的速度擦除数字
                    } else {
                        for (const step of this.createEraseSteps(layout)) step();
                    }
                }

                // --- Step 3：展示图案并播放动作栏标题 ---
                if (time === step3Tick) {
                    // 跳过图案展示时，动画到此结束，由外部直接退出关卡
                    if (level.skipFigure) {
                        additionalCallback?.onFinished?.();
                        return false;
                    }
                    additionalCallback?.onFigureShowing?.();
                    // 加载通关图案
                    const structureId = level.figureStructureId;
                    if (structureId) lib.StructureUtils.placeAsync(structureId, level.board.layout.startLocation);

                    // 显示动作栏标题
                    players.forEach(player => player.onScreenDisplay.setActionBar({ translate: level.name }));
                    showFigureName();

                    // 播放音乐
                    lib.PlayerUtils.getAll().forEach(player => player.playMusic("show_picture", { loop: false }));
                }

                // --- Step 4：动画结束 ---
                if (time >= step4Tick) {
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

    /** 播放离场动画。
     * @param animation 动画时长。默认使用玩家设置。
     */
    static playExitAnimation(
        level: AnimationTarget,
        additionalCallback?: ExitAnimationAdditionalCallback,
        animation: AnimationSettings = animationSettings,
    ) {
        const players = lib.PlayerUtils.getAll();

        // ===== 关闭动画时 =====

        // 直接重置场地并解锁玩家
        if (!animation.enabled) {
            additionalCallback?.onSceneLoaded?.();
            additionalCallback?.onFadeOut?.();
            additionalCallback?.onFinished?.();
            return;
        }

        // ===== 开启动画时 =====

        // 初始化变量
        const step1Tick = animation.playerCameraFadeInTime;
        const step2Tick = step1Tick + animation.playerCameraHoldTime;
        const step3Tick = step2Tick + animation.playerCameraFadeOutTime;

        // 开始时，锁定玩家并黑屏淡入
        lib.PlayerUtils.lockPlayers(players);
        this.fadeCamera(players, animation);
        lib.gameSystem.unsubscribeTimeline("exitAnimation");
        lib.gameSystem.subscribeTimeline("exitAnimation", time => {
            // 淡入结束后，立刻解锁玩家并加载场地，然后终止时间线
            if (time === step1Tick) {
                level.game.themeManager.current.load().then(() => additionalCallback?.onSceneLoaded?.());
            } else if (time === step2Tick) {
                lib.PlayerUtils.unlockPlayers(players);
                additionalCallback?.onFadeOut?.();
            } else if (time >= step3Tick) {
                additionalCallback?.onFinished?.();
                return false;
            }
        });
    }

    // #endregion
}

// #endregion
