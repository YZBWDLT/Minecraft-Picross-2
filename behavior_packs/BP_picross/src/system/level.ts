// *-*-*-*-*-*-* 关卡 *-*-*-*-*-*-*
// 游戏关卡本身的定义：关卡流程（开场、结束、退场）与进度。面板操作交给 Board。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as constants from "../constants";
import * as picross from "./picross";
import type { LevelData } from "../registry/levels";
import { LevelAnimation } from "./animation";
import { progress } from "./progress";
import type { Menu } from "./menu";
import { Board, type BoardLayout } from "./board";

/** 代表一个普通关卡。 */
export class Level {
    constructor(menu: Menu, data: LevelData, level: number) {
        this.menu = menu;
        this.game = new picross.PicrossGame(data, data);
        this.board = new Board(this.game);
        this.board.onChanged = () => {
            if (this.game.isSolved()) this.finish();
        };
        this.figureStructureId = data.figureStructureId;
        this.name = data.name;
        this.level = level;
        this.activate();
        this.start();
    }

    /** 该关卡对应的选关界面。 */
    readonly menu: Menu;

    /** 代表本关使用的数织实例。 */
    readonly game: picross.PicrossGame;

    /** 本关的面板。 */
    readonly board: Board;

    /** 通关后展示的图案结构 ID。 */
    readonly figureStructureId: string | undefined;

    /** 本关的名称，应指定为语言文件键名。 */
    readonly name: string | undefined;

    /** 本关的关卡编号。 */
    readonly level: number;

    /** 本关的面板布局。 */
    get boardLayout(): BoardLayout {
        return this.board.layout;
    }

    /** 关卡的面板是否可操作，当不可操作时会阻止玩家对面板的操作。 */
    get boardOperable(): boolean {
        return this.board.operable;
    }

    set boardOperable(value: boolean) {
        this.board.operable = value;
    }

    /** 清空上一阶段的时间线与事件，重新挂上本关卡需要的监听。 */
    activate() {
        // 终止所有时间线和事件
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();

        // ===== 玩家破坏方块检测 =====
        // 只允许挖掉棋盘内的格子方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event =>
            this.board.handleBreak(event),
        );

        // ===== 玩家使用物品检测 =====
        // 当玩家使用了退出物品后，离开关卡
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.afterEvents.itemUse, event => {
            const { itemStack } = event;
            if (itemStack.typeId === constants.QuitLevelId) this.exit();
        });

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
                    lib.ItemUtils.inventory.set(player, 0, constants.PencilAndEraserId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 1, constants.CellBlockId, { itemLock: minecraft.ItemLockMode.slot });
                    lib.ItemUtils.inventory.set(player, 8, constants.QuitLevelId, { itemLock: minecraft.ItemLockMode.slot });
                });
                this.board.setGrid();
            },
        });
    }

    /** 结束关卡。 */
    finish() {
        if (this.finished) return;
        this.finished = true;

        // 禁止玩家操作面板
        this.boardOperable = false;

        // 标记关卡已完成
        progress.markCleared(this.menu.mode, this.menu.chapter, this.level);

        // 撤销辅助网格
        this.board.removeGrid();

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
        this.boardOperable = false;

        // 撤销辅助网格
        this.board.removeGrid();

        // 播放结束动画，并在播放结束之后返回菜单
        LevelAnimation.playExitAnimation(this, {
            onSceneLoaded: () => {
                lib.PlayerUtils.getAll().forEach(player => player.runCommand("clear @s"));
            },
            onFadeOut: () => {
                const { page, mode, chapter } = this.menu;
                // 退出或通关后回到菜单时，默认选中刚才这一关
                this.menu.start(page, mode, chapter, this.level);
            },
        });
    }

    /** 保存当前的面板。 */
    saveBoard() {}

    /** 加载当前的面板。 */
    loadBoard() {}
}
