// *-*-*-*-*-*-* 主菜单 *-*-*-*-*-*-*
// 主菜单界面与选关界面。作为广义上的“关卡”，它负责摆放选关实体并启动具体的关卡。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as common from "./common";
import { levels } from "../registry/level";
import { chooseNormalLevelMenu } from "../registry/menuPage";
import { Level } from "./level";
import { TutorialLevel } from "./tutorial";
import { tutorialSteps } from "../registry/tutorialSteps";
import type { MinecraftPicrossGame } from "./game";
import { MenuPageManager } from "./menu/page";

// #region 菜单

/** 代表一个菜单关卡。 */
export class Menu {
    constructor(game: MinecraftPicrossGame) {
        this.game = game;
        this.pageManager = new MenuPageManager(game, this);
        // 先挂监听再启动：start 里会在动作栏开一条时间线，晚于 activate 才不会被它清掉
        this.activate();
        this.start(common.MenuPage.ChooseLevel);
    }

    /** 所属的游戏实例。 */
    readonly game: MinecraftPicrossGame;

    /** 当前所处的页面。 */
    page: common.MenuPage = common.MenuPage.MainMenu;

    /** 当前页面所开启的章节。 */
    chapter: number = 1;

    /** 该选关页面所对应的模式。 */
    mode: common.Mode = common.Mode.Main;

    /** 当前正在运行的关卡。若当前不存在正在运行的关卡，返回`undefined`。 */
    level: Level | TutorialLevel | undefined;

    /** 启动主菜单。 */
    start(page: common.MenuPage, mode: common.Mode = common.Mode.Main, chapter: number = 1, selectLevel: number = 1) {
        // 设置当前未开启任何关卡
        this.level = void 0;

        // 设置菜单状态
        this.page = page;
        this.mode = mode;
        this.chapter = chapter;

        // 播放音乐并移除玩家的物品
        lib.PlayerUtils.getAll().forEach(player => this.initPlayer(player));

        // 放置菜单页面并默认选中指定关卡
        this.pageManager.gridButtonSelected = selectLevel;
        this.pageManager.place(chooseNormalLevelMenu);
    }

    /** 开始关卡。 */
    startLevel(level: number) {
        const levelData = levels[this.mode][this.chapter]?.[level - 1];
        if (!levelData)
            return minecraft.world.sendMessage(`§c不合法的关卡。请确认关卡 ${this.mode}: ${this.chapter}-${level} 是否存在`);
        this.level = new Level(this.game, this, levelData, level);
        lib.PlayerUtils.getAll().forEach(player => player.stopMusic());

        // 清除原有实体
        lib.EntityUtils.removeAll({ families: ["picross:level_button"] });
        lib.EntityUtils.removeAll({ type: "picross:page" });
    }

    /** 开始教程关卡。教程永远是第 0 章。 */
    startTutorial() {
        const levelData = levels[this.mode][0]?.[0];
        if (!levelData) return minecraft.world.sendMessage(`§c当前模式没有教程关卡。`);
        this.level = new TutorialLevel(this.game, this, this.mode, levelData, tutorialSteps[this.mode]);
        lib.PlayerUtils.getAll().forEach(player => player.stopMusic());

        // 清除原有实体
        lib.EntityUtils.removeAll({ families: ["picross:level_button"] });
        lib.EntityUtils.removeAll({ type: "picross:page" });
    }

    /** 当主菜单初始化或玩家重新进入时，初始化玩家。 */
    initPlayer(player: minecraft.Player) {
        player.playMusic("select_common_level", { loop: true, fade: 1 });
        lib.ItemUtils.removeItem(player);
        const theme = this.game.themeManager.current;
        player.teleport(theme.getOffsetLocation(0, 1, 22), { facingLocation: theme.getOffsetLocation(0, 1, 0) });
    }

    /** 清空上一阶段的时间线与事件，重新挂上主菜单需要的监听。 */
    activate() {
        // ===== 终止所有时间线和事件 =====
        lib.gameSystem.unsubscribeAllTimelines();
        lib.gameSystem.unsubscribeAllEvents();

        // ===== 玩家使用物品检测 =====
        // 阻止玩家使用除规定外的物品，不阻止开发者
        lib.gameSystem.subscribeEvent("playerUseItemTest", minecraft.world.beforeEvents.itemUse, event => {
            event.cancel = !event.source.hasTag(common.AllowInteract);
            if (common.AllowedItems.includes(event.itemStack.typeId)) event.cancel = false;
        });

        // ===== 玩家破坏方块检测 =====
        // 阻止玩家破坏一切方块，不阻止开发者
        lib.gameSystem.subscribeEvent("playerBreakBlockTest", minecraft.world.beforeEvents.playerBreakBlock, event => {
            event.cancel = !event.player.hasTag(common.AllowBreakBlock);
        });

        // ===== 玩家与方块交互检测 =====
        // 阻止玩家的一切交互，不阻止开发者
        lib.gameSystem.subscribeEvent("playerInteractWithBlockTest", minecraft.world.beforeEvents.playerInteractWithBlock, event => {
            event.cancel = !event.player.hasTag(common.AllowInteract);
        });

        // ===== 有新玩家加入时 =====
        // 播放音乐
        lib.gameSystem.subscribeEvent("playerJoinGame", minecraft.world.afterEvents.playerSpawn, event => {
            const { initialSpawn, player } = event;
            if (!initialSpawn) return;
            this.initPlayer(player);
        });
    }

    // ===== 菜单页面 =====

    /** 主菜单页面管理器，可以管理主菜单的页面。 */
    readonly pageManager: MenuPageManager;
}

// #endregion
