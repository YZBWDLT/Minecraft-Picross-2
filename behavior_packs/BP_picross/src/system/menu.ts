// *-*-*-*-*-*-* 主菜单 *-*-*-*-*-*-*
// 主菜单界面与选关界面。作为广义上的“关卡”，它负责摆放选关实体并启动具体的关卡。

import * as minecraft from "@minecraft/server";
import * as lib from "../lib";
import * as common from "./common";
import * as picross from "./picross";
import { levels } from "../registry/levels";
import { Level } from "./level";
import { TutorialLevel } from "./tutorial";
import { tutorialSteps } from "../registry/tutorialSteps";
import type { MinecraftPicrossGame } from "./game";

/** 代表一个菜单关卡。 */
export class Menu {
    constructor(game: MinecraftPicrossGame) {
        this.game = game;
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

        // 放置按钮实体
        this.placeButtons();

        // 默认选中第一关。这一章连第一关都没有时，setLevelSelected 会直接返回
        this.setLevelSelected(selectLevel);
    }

    changeChapter(chapter: number) {
        this.chapter = chapter;
        this.placeButtons(false);
        this.setLevelSelected(1);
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
            if (!event.isFirstEvent) return;

            // --- 玩家与关卡按钮交互 ---

            // 如果玩家和关卡编号交互，则尝试启动关卡
            // 关卡按钮是 3×3 的正置面板，实体本身就在面板中心，所以拿交互点的 XZ 与实体位置比较即可
            const hitX = event.block.location.x + event.faceLocation.x;
            const hitZ = event.block.location.z + event.faceLocation.z;
            for (const button of lib.EntityUtils.get(undefined, { families: ["picross:level_button"] })) {
                if (Math.abs(hitX - button.location.x) > 1.5) continue;
                if (Math.abs(hitZ - button.location.z) > 1.5) continue;

                // 退出按钮和教程按钮也在同一个类型族里，它们的 ID 不是 level_button_<数字>，解析出来不是整数
                const level = Number(button.typeId.slice("picross:level_button_".length));

                // 教程按钮：直接进入教程关卡
                if (button.typeId === "picross:level_button_tutorial") {
                    minecraft.system.run(() => {
                        lib.PlayerUtils.broadcast({ sound: "random.click" });
                        this.startTutorial();
                    });
                    return;
                }
                if (!Number.isInteger(level)) continue;

                // 点击音效
                minecraft.system.run(() => lib.PlayerUtils.broadcast({ sound: "random.click" }));

                // 按钮还没被选中：选中这一关；已经选中：进入关卡
                if (button.getProperty("picross:pressed") !== true) {
                    minecraft.system.run(() => this.setLevelSelected(level));
                } else {
                    minecraft.system.run(() => this.startLevel(level));
                }
                return;
            }

            // --- 玩家与选页条交互 ---

            // 选页条由「左箭头 + 各页数字 + 右箭头」组成，每个元素占 2 格，整体以实体为中心
            const [pageBar] = lib.EntityUtils.getType("picross:page");
            if (pageBar === undefined) return;
            const barX = pageBar.location.x;
            const barZ = pageBar.location.z;

            // 交互点是取自方块表面的，而方块通常比选页条低一两格（条是悬空的薄片），
            // 直接拿命中点的 X 去比，会和玩家看到的位置差出一大截。这里改成把视线与选页条所在的平面求交，
            // 得到玩家真正指着的那个点。
            let aimX = hitX;
            let aimZ = hitZ;
            const eye = event.player.getHeadLocation();
            const direction = event.player.getViewDirection();
            if (direction.y < -0.01) {
                // 图案在实体上方 1.0~1.2 模型像素处，取中间值当作判定平面
                const distance = (pageBar.location.y + 1.1 / 16 - eye.y) / direction.y;
                if (distance > 0) {
                    aimX = eye.x + direction.x * distance;
                    aimZ = eye.z + direction.z * distance;
                }
            }

            // 投影点会落到条的前后一两格，所以这里留 2.5 格余量；再往前就是关卡按钮的区域，上面已优先处理过
            if (Math.abs(aimZ - barZ) > 2.5) return;

            const maxPage = pageBar.getProperty("picross:max_page") as number;
            const currentPage = pageBar.getProperty("picross:current_page") as number;

            // 第 slot 个元素的中心在「实体 x + (slot - (maxPage + 1) / 2) * 2」处，反解出离得最近的一个。
            // 正好落在两个元素的交界处时归左边那个，所以用「减半后向上取整」代替 Math.round
            const slot = Math.ceil((aimX - barX) / 2 + (maxPage + 1) / 2 - 0.5);
            if (slot < 0 || slot > maxPage + 1) return;

            // 两端是箭头，中间的数字直接就是页数
            const targetPage = slot === 0 ? currentPage - 1 : slot === maxPage + 1 ? currentPage + 1 : slot;
            const page = Math.min(maxPage, Math.max(1, targetPage));
            if (page === currentPage) return;

            // 切换页面，模式保持不变
            minecraft.system.run(() => {
                lib.PlayerUtils.broadcast({ sound: "random.click" });
                this.changeChapter(page);
                pageBar.setProperty("picross:current_page", page);
            });
        });

        // ===== 有新玩家加入时 =====
        // 播放音乐
        lib.gameSystem.subscribeEvent("playerJoinGame", minecraft.world.afterEvents.playerSpawn, event => {
            const { initialSpawn, player } = event;
            if (!initialSpawn) return;
            this.initPlayer(player);
        });
    }

    // ===== 菜单布局 =====

    /** 在主菜单显示特定关卡的图案，并将特定的关卡按钮显示为选中状态。 */
    setLevelSelected(level: number) {
        const levelData = levels[this.mode][this.chapter]?.[level - 1];
        if (levelData === undefined) return; // 这一章没有这一关，直接什么都不做

        // 先将所有按钮都改为未按下的状态
        for (let index = 1; index <= 15; index++) {
            const [button] = lib.EntityUtils.getType(`picross:level_button_${index}`);
            if (button === undefined) continue;
            button.setProperty("picross:pressed", false);
        }

        // 再单独把被选中的按钮改为已按下的状态
        const [selectedButton] = lib.EntityUtils.getType(`picross:level_button_${level}`);
        if (selectedButton !== undefined) selectedButton.setProperty("picross:pressed", true);

        // 在动作栏显示这一关的信息
        this.showLevelData(level);

        // 还原上一张图案覆盖的场景
        this.game.themeManager.current.loadFigureArea();

        // 图案的中心位于面板中心向 -z 方向偏移 10 格处
        const width = levelData.columnClues.length;
        const height = levelData.rowClues.length;
        const from = this.game.themeManager.current.getOffsetLocation(-Math.floor(width / 2), 0, -10 - Math.floor(height / 2));
        const to = { x: from.x + width - 1, y: from.y, z: from.z + height - 1 };

        const cleared = this.game.progress.isCleared(this.mode, this.chapter, level);

        // 已通关且有图案结构：直接加载这关的图案
        const structureId = levelData.figureStructureId;
        if (cleared && structureId !== undefined) {
            lib.StructureUtils.placeAsync(structureId, from);
            return;
        }

        // 其余情况先铺满格子方块
        lib.BlockUtils.fill({ id: common.CellBlockId, from, to });

        // 未通关：铺满格子方块即可，到此为止
        if (!cleared) return;

        // 已通关但没有图案结构：把答案中应当填涂的格子挖掉
        const answer = picross.PicrossGame.getAnswerFromClue(levelData);
        if (!answer) return;
        for (let row = 0; row < height; row++) {
            const answerRow = answer[row];
            if (answerRow === undefined) continue;
            for (let column = 0; column < width; column++) {
                if (answerRow[column] !== true) continue;
                lib.BlockUtils.set({ id: "minecraft:air", location: { x: from.x + column, y: from.y, z: from.z + row } });
            }
        }
    }

    /** 摆放选关界面的 15 个关卡按钮、翻页条、退出按钮与教程按钮。 */
    placeButtons(resetPage = true) {
        const LevelButtonGrid = { columns: 5, spacing: 5, firstX: -10, firstZ: 4 };
        const theme = this.game.themeManager.current;

        // 清除原有实体
        lib.EntityUtils.removeAll({ families: ["picross:level_button"] });

        // 关卡实体
        for (let level = 1; level <= 15; level++) {
            const index = level - 1;
            const column = index % LevelButtonGrid.columns;
            const row = Math.floor(index / LevelButtonGrid.columns);
            const levelButtonEntity = lib.EntityUtils.add(
                `picross:level_button_${level}`,
                theme.getOffsetLocation(
                    LevelButtonGrid.firstX + column * LevelButtonGrid.spacing + 0.5, // 这里加0.5做实体生成位置中心化
                    1,
                    LevelButtonGrid.firstZ + row * LevelButtonGrid.spacing + 0.5,
                ),
            );

            // 显示其通关状态
            levelButtonEntity.setProperty("picross:solved", this.game.progress.isCleared(this.mode, this.chapter, level));
        }

        // 翻页条
        // 教程永远是第 0 章，不单独占一页，所以页数 = 章节数 - 1；只有 1 页时不需要翻页
        if (resetPage) {
            lib.EntityUtils.removeAll({ type: "picross:page" });
            const maxPage = levels[this.mode].length - 1;
            if (maxPage >= 2) {
                const pageEntity = lib.EntityUtils.add("picross:page", theme.getOffsetLocation(0.5, 1, 19));
                pageEntity.setProperty("picross:max_page", maxPage);
                pageEntity.setProperty("picross:current_page", this.chapter);
            }
        }

        // 退出与教程按钮
        lib.EntityUtils.add("picross:level_button_quit", theme.getOffsetLocation(-14.5, 1, 1.5));
        lib.EntityUtils.add("picross:level_button_tutorial", theme.getOffsetLocation(15.5, 1, 1.5));
    }

    /** 通过动作栏标题显示关卡信息。 */
    showLevelData(level: number) {
        const levelData = levels[this.mode][this.chapter]?.[level - 1];
        if (levelData === undefined) return;

        const width = levelData.columnClues.length;
        const height = levelData.rowClues.length;
        // 未通关的关卡不剧透名字
        const name = this.game.progress.isCleared(this.mode, this.chapter, level) ? { translate: levelData.name } : { text: "???" };
        const message = {
            rawtext: [{ text: `${this.chapter}-${level} | ` }, name, { text: ` §r(${width}x${height})` }],
        };

        // 动作栏的文字会自己淡出，所以用时间线每秒补发一次。换选时重开时间线，进入关卡时由 activate 统一终止
        const show = () => lib.PlayerUtils.getAll().forEach(player => player.onScreenDisplay.setActionBar(message));
        show();
        lib.gameSystem.unsubscribeTimeline("showLevelData");
        lib.gameSystem.subscribeTimeline("showLevelData", show, 20);
    }
}
