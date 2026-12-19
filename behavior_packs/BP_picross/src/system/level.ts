// *-*-*-*-*-*-* 关卡 *-*-*-*-*-*-*
// 游戏关卡本身的定义：关卡流程（开场、结束、退场）与进度。面板操作交给 Board。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as common from "./common";
import * as picross from "./picross";
import { LevelAnimation } from "./animation";
import type { Menu } from "./menu";
import { Board } from "./board";
import type { MinecraftPicrossGame } from "./game";

/** 代表一个关卡的数据。 */
export interface LevelData extends picross.PuzzleDefinition, picross.GameOptions {
    /** 在最后谜题完成时展示的名称，应指定为语言文件中的键名。 */
    name: string;

    /** 游戏结束后展示的图案的结构。 */
    figureStructureId?: string;
}

/** 代表一个普通关卡。 */
export class Level {
    constructor(game: MinecraftPicrossGame, menu: Menu, data: LevelData, level: number) {
        this.game = game;
        this.menu = menu;
        this.puzzle = new picross.PicrossGame(data, data);
        this.board = new Board(game, this.puzzle);
        this.board.onChanged = () => {
            if (this.puzzle.isSolved()) this.finish();
        };
        this.board.onMistake = () => this.onMistake();
        this.figureStructureId = data.figureStructureId;
        this.name = data.name;
        this.level = level;
        this.activate();
        this.start();
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 该关卡对应的选关界面。 */
    readonly menu: Menu;

    /** 代表本关使用的数织实例。 */
    readonly puzzle: picross.PicrossGame;

    /** 本关的面板。 */
    readonly board: Board;

    /** 通关后展示的图案结构 ID。 */
    readonly figureStructureId: string | undefined;

    /** 本关的名称，应指定为语言文件键名。 */
    readonly name: string | undefined;

    /** 本关的关卡编号。 */
    readonly level: number;

    /** 清空上一阶段的时间线与事件，重新挂上本关卡需要的监听。 */
    activate() {
        // 终止所有时间线和事件
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();

        // ===== 玩家使用物品检测 =====
        // 阻止玩家使用除规定外的物品，不阻止开发者
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.beforeEvents.itemUse, event => {
            event.cancel = !event.source.hasTag(common.AllowInteract);
            if (common.AllowedItems.includes(event.itemStack.typeId)) event.cancel = false;
            if (event.itemStack.typeId === common.QuitLevelId)
                minecraft.system.run(() => {
                    this.exit();
                });
        });

        // ===== 玩家破坏方块检测 =====
        // 只允许挖掉面板内的格子方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event =>
            this.board.handleBreak(event),
        );

        // ===== 玩家与方块交互检测 =====
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event =>
            this.board.handleInteract(event),
        );
    }

    // ===== 关卡基础操作 =====

    /** 关卡是否已结束。 */
    private finished = false;

    /** 退场流程是否已经启动。 */
    private exiting = false;

    /** 自动纠正模式下超时，通关时不展示图案。 */
    skipFigure = false;

    /** 已用时间（秒），包含挖错罚时。 */
    private elapsedSeconds = 0;

    /** 已挖错的次数。 */
    private mistakeCount = 0;

    /** 启动关卡。 */
    start() {
        // 播放开始动画
        LevelAnimation.playStartAnimation(this, {
            onBoardAppear: () => {
                lib.PlayerUtils.getAll().forEach(player => player.playMusic("game_1", { loop: true }));
            },
            onFinished: () => {
                // 给予玩家物品
                lib.PlayerUtils.getAll().forEach(player => {
                    lib.ItemUtils.inventory.set(player, 0, common.PencilAndEraserId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 1, common.CellBlockId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 8, common.QuitLevelId, { itemLock: minecraft.ItemLockMode.slot });
                });
                this.board.setGrid();
                this.startTimer();
            },
        });
    }

    /** 结束关卡。 */
    finish() {
        if (this.finished) return;
        this.finished = true;

        // 停止计时
        lib.gameSystem.unsubscribeTimeline("levelTimer");

        // 禁止玩家操作面板
        this.board.operable = false;

        // 自动纠正模式下超过 60 分钟：不记录通关，并且通关动画不展示图案
        if (this.game.autoCorrectEnabled && this.elapsedSeconds > 60 * 60) this.skipFigure = true;
        else this.game.progress.markCleared(this.menu.mode, this.menu.chapter, this.level);

        // 撤销辅助网格
        this.board.removeGrid();

        // 移除玩家的所有物品
        lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));

        // 播放结束音乐和动画
        LevelAnimation.playFinishAnimation(this, {
            onFinished: () => {
                this.exit();
            },
        });
    }

    /** 离开关卡并播放退场动画。 */
    exit() {
        if (this.exiting) return;
        this.exiting = true;

        // 终止所有时间线和事件，重新挂上菜单的监听
        this.menu.activate();

        // 禁止玩家操作面板
        this.board.operable = false;

        // 撤销辅助网格
        this.board.removeGrid();

        // 播放结束动画，并在播放结束之后返回菜单
        LevelAnimation.playExitAnimation(this, {
            onSceneLoaded: () => {
                lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));
            },
            onFadeOut: () => {
                const { mode, chapter } = this.menu;
                // 退出或通关后回到菜单时，默认选中刚才这一关
                this.menu.start(mode, chapter, this.level);
            },
        });
    }

    // ===== 计时与自动纠正 =====

    /** 在动作栏显示本关编号与用时。 */
    private showTimer() {
        const minutes = Math.floor(this.elapsedSeconds / 60).toString().padStart(2, "0");
        const seconds = (this.elapsedSeconds % 60).toString().padStart(2, "0");
        const message = `${this.menu.chapter}-${this.level} | ${minutes}:${seconds}`;
        lib.PlayerUtils.getAll().forEach(player => player.onScreenDisplay.setActionBar(message));
    }

    /** 启动计时器。 */
    private startTimer() {
        lib.gameSystem.unsubscribeTimeline("levelTimer");
        this.showTimer();
        lib.gameSystem.subscribeTimeline(
            "levelTimer",
            () => {
                this.elapsedSeconds++;
                this.showTimer();
            },
            20,
        );
    }

    /** 挖错格子：按次数累计罚时。 */
    private onMistake() {
        this.mistakeCount++;
        this.elapsedSeconds += Math.min(this.mistakeCount * 2, 10) * 60;
        this.showTimer();
    }

    /** 保存当前的面板。 */
    saveBoard() {}

    /** 加载当前的面板。 */
    loadBoard() {}
}
