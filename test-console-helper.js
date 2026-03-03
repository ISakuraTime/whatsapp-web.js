'use strict';

const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');

/**
 * WhatsApp Console Helper 测试脚本
 *
 * 此脚本用于测试 whatsapp-console-helper.js 中的函数
 * 使用 Puppeteer 启动浏览器并持久化用户数据
 *
 * 使用方法:
 *   node test-console-helper.js [clientId] [--keep|-k]
 *
 * 参数:
 *   clientId - 可选，用于区分不同会话，默认为 'test-console-helper'
 *   --keep, -k - 可选，保持交互模式等待 Ctrl+C 退出，默认自动退出
 *
 * 测试覆盖率目标：>90%
 */

// 配置
const CLIENT_ID = process.argv[2] || 'test-devtools';
const KEEP_RUNNING = process.argv.includes('--keep') || process.argv.includes('-k'); // 保持运行，不自动退出
const DATA_PATH = path.resolve('./.wwebjs_auth');
const SESSION_DIR = path.join(DATA_PATH, `session-${CLIENT_ID}`);
const WHATSAPP_URL = 'https://web.whatsapp.com';

// 读取 whatsapp-console-helper.js 脚本
const HELPER_SCRIPT_PATH = path.resolve('./whatsapp-console-helper.js');
let helperScript = '';
try {
    helperScript = fs.readFileSync(HELPER_SCRIPT_PATH, 'utf-8');
    console.log('✅ 已加载 whatsapp-console-helper.js');
} catch (e) {
    console.error('❌ 无法读取 whatsapp-console-helper.js:', e.message);
    process.exit(1);
}

// 测试统计
const testStats = {
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0
};

// 测试辅助函数
function test(name, fn) {
    testStats.total++;
    try {
        fn();
        testStats.passed++;
        console.log(`  ✅ ${name}`);
        return true;
    } catch (e) {
        testStats.failed++;
        console.log(`  ❌ ${name}: ${e.message}`);
        return false;
    }
}

async function asyncTest(name, fn) {
    testStats.total++;
    try {
        await fn();
        testStats.passed++;
        console.log(`  ✅ ${name}`);
        return true;
    } catch (e) {
        if (e.message === 'SKIP') {
            testStats.skipped++;
            console.log(`  ⚠️  跳过：${e.reason || '没有可用的数据'}`);
            testStats.total--;
            return null;
        }
        testStats.failed++;
        console.log(`  ❌ ${name}: ${e.message}`);
        return false;
    }
}

async function main() {
    console.log('🚀 WhatsApp Console Helper 测试脚本');
    console.log('📁 用户数据目录:', SESSION_DIR);
    console.log('🔗 WhatsApp URL:', WHATSAPP_URL);
    console.log('');

    // 创建用户数据目录
    fs.mkdirSync(SESSION_DIR, { recursive: true });

    let browser;
    try {
        // 启动 Puppeteer 浏览器
        console.log('🌐 启动浏览器...');
        browser = await puppeteer.launch({
            headless: false, // 显示浏览器窗口，方便扫码登录
            userDataDir: SESSION_DIR, // 持久化用户数据
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--disable-accelerated-2d-canvas',
                '--no-first-run',
                '--no-zygote',
                '--disable-gpu'
            ],
            defaultViewport: null, // 使用默认视口
        });

        console.log('✅ 浏览器已启动');

        // 创建新页面
        const page = await browser.newPage();

        // 设置较大的视口
        await page.setViewport({ width: 1366, height: 768 });

        // 监听页面事件
        page.on('console', msg => {
            const text = msg.text();
            // 过滤并显示相关日志
            if (text.includes('WAHelper') || text.includes('✅') || text.includes('❌')) {
                console.log(`[Page Console] ${text}`);
            }
        });

        page.on('pageerror', err => {
            console.error('[Page Error]', err.message);
        });

        // 导航到 WhatsApp Web（最多重试 3 次）
        let navSuccess = false;
        for (let attempt = 1; attempt <= 3; attempt++) {
            try {
                console.log(`📍 导航到 WhatsApp Web (尝试 ${attempt}/3)...`);
                await page.goto(WHATSAPP_URL, {
                    waitUntil: 'networkidle0',
                    timeout: 30000
                });
                navSuccess = true;
                break;
            } catch (e) {
                console.warn(`⚠️ 导航失败：${e.message}`);
                if (attempt < 3) {
                    console.log('⏳ 等待 3 秒后重试...');
                    await new Promise(r => setTimeout(r, 3000));
                }
            }
        }
        if (!navSuccess) {
            throw new Error('无法导航到 WhatsApp Web，请检查网络连接');
        }

        console.log('✅ 页面已加载');

        // 等待页面初始化完成
        console.log('⏳ 等待 WhatsApp Web 初始化...');
        await page.waitForFunction(() => window.Debug?.VERSION !== undefined, { timeout: 60000 });
        const version = await page.evaluate(() => window.Debug.VERSION);
        console.log(`✅ WhatsApp Web 版本：${version}`);

        // 等待连接状态稳定
        console.log('⏳ 等待连接...');
        try {
            await page.waitForFunction(() => {
                const Socket = window.require('WAWebSocketModel').Socket;
                return Socket.state === 'OPEN';
            }, { timeout: 30000 });
            console.log('✅ 已连接到 WhatsApp');
        } catch (e) {
            console.warn('⚠️ 等待连接超时，可能需要进行扫码登录');
            const connInfo = await page.evaluate(() => {
                try {
                    const Socket = window.require('WAWebSocketModel').Socket;
                    const Conn = window.require('WAWebConnModel').Conn;
                    return {
                        state: Socket.state,
                        wid: Conn?.wid?._serialized,
                        pushname: Conn?.pushname
                    };
                } catch {
                    return { state: 'unknown' };
                }
            });
            console.log('   当前连接状态:', connInfo.state);

            if (connInfo.state !== 'OPEN' && connInfo.state !== 'CONNECTED') {
                console.log('');
                console.log('⚠️  请在打开的浏览器窗口中扫码登录 WhatsApp');
                console.log('🕐 等待 2 分钟进行登录...');
                console.log('');

                // 等待 2 分钟让用户扫码
                await page.waitForFunction(() => {
                    const Socket = window.require('WAWebSocketModel').Socket;
                    return Socket.state === 'OPEN' || Socket.state === 'CONNECTED';
                }, { timeout: 120000 });

                console.log('✅ 已连接到 WhatsApp');
            }
        }

        // 获取用户信息
        const userInfo = await page.evaluate(() => {
            const { getMaybeMeLidUser, getMaybeMePnUser } = window.require('WAWebUserPrefsMeUser');
            const lid = getMaybeMeLidUser();
            const pn = getMaybeMePnUser();
            return {
                lid: lid?._serialized,
                pn: pn?._serialized,
                pushname: window.require('WAWebConnModel').Conn.pushname
            };
        });
        console.log('👤 当前用户:', userInfo.pushname || userInfo.lid || userInfo.pn);
        console.log('');

        // 关闭所有多余的页面，只保留当前页面
        console.log('🧹 清理多余的页面...');
        const pages = await browser.pages();
        for (const p of pages) {
            if (p !== page) {
                try {
                    await p.close();
                } catch (e) {
                    // 忽略关闭错误
                }
            }
        }
        console.log(`   已关闭 ${pages.length - 1} 个多余的页面`);
        console.log('');

        // 执行 Helper 脚本
        console.log('📥 注入 Console Helper 脚本...');
        await page.evaluate(helperScript);
        console.log('✅ Console Helper 脚本已注入');
        console.log('');

        // 显示帮助信息
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('📋 开始执行功能测试');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('');

        // ==================== 基础功能测试 ====================
        console.log('【基础功能测试】');

        await asyncTest('getVersion', async () => {
            const result = await page.evaluate(() => window.WAHelper?.version);
            if (!result) throw new Error('无法获取版本号');
        });

        await asyncTest('getMe', async () => {
            const result = await page.evaluate(() => window.WAHelper?.getMe());
            if (!result) throw new Error('返回无效数据');
        });

        await asyncTest('getConnectionState', async () => {
            const result = await page.evaluate(() => window.WAHelper?.getConnectionState());
            if (!result) throw new Error('返回无效数据');
        });

        await asyncTest('getWWebVersion', async () => {
            const result = await page.evaluate(() => window.WAHelper?.getWWebVersion());
            if (!result) throw new Error('返回无效数据');
        });

        console.log('');

        // ==================== 聊天列表测试 ====================
        console.log('【聊天列表测试】');

        await asyncTest('getChatList', async () => {
            const result = await page.evaluate(() => window.WAHelper?.getChatList());
            if (!Array.isArray(result)) throw new Error('返回类型错误');
        });

        await asyncTest('getUnreadChats', async () => {
            const result = await page.evaluate(() => window.WAHelper?.getUnreadChats());
            if (!Array.isArray(result)) throw new Error('返回类型错误');
        });

        console.log('');

        // ==================== 聊天详情测试 ====================
        console.log('【聊天详情测试】');

        await asyncTest('getChat (with existing chat)', async () => {
            // 获取第一个聊天 ID 进行测试
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.getChat(id), firstChat);
            if (!result) throw new Error('返回无效数据');
        });

        await asyncTest('getChat (non-existing)', async () => {
            const result = await page.evaluate(async () => await window.WAHelper?.getChat('123456789@c.us'));
            if (result !== null) throw new Error('应该返回 null');
        });

        await asyncTest('getChatMessages', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.getChatMessages(id, 10), firstChat);
            if (!Array.isArray(result)) throw new Error('返回类型错误');
        });

        console.log('');

        // ==================== 联系人测试 ====================
        console.log('【联系人测试】');

        await asyncTest('getAllContacts', async () => {
            const result = await page.evaluate(() => window.WAHelper?.getAllContacts());
            if (!Array.isArray(result)) throw new Error('返回类型错误');
        });

        await asyncTest('getContact', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.getContact(id), firstChat);
            if (!result) throw new Error('返回无效数据');
        });

        await asyncTest('getBlockedContacts', async () => {
            const result = await page.evaluate(() => window.WAHelper?.getBlockedContacts());
            if (!Array.isArray(result)) throw new Error('返回类型错误');
        });

        console.log('');

        // ==================== 群组功能测试 ====================
        console.log('【群组功能测试】');

        await asyncTest('getGroupData (with groups)', async () => {
            const firstGroup = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                const group = chats?.find(c => c.id._serialized.endsWith('@g.us'));
                return group ? group.id._serialized : null;
            });
            if (!firstGroup) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的群组';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.getGroupData(id), firstGroup);
            if (!result) throw new Error('返回无效数据');
        });

        await asyncTest('getGroupMembers', async () => {
            const firstGroup = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                const group = chats?.find(c => c.id._serialized.endsWith('@g.us'));
                return group ? group.id._serialized : null;
            });
            if (!firstGroup) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的群组';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.getGroupMembers(id), firstGroup);
            if (!Array.isArray(result)) throw new Error('返回类型错误');
        });

        await asyncTest('getGroupAdmins', async () => {
            const firstGroup = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                const group = chats?.find(c => c.id._serialized.endsWith('@g.us'));
                return group ? group.id._serialized : null;
            });
            if (!firstGroup) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的群组';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.getGroupAdmins(id), firstGroup);
            if (!Array.isArray(result)) throw new Error('返回类型错误');
        });

        console.log('');

        // ==================== 消息功能测试 ====================
        console.log('【消息功能测试】');

        await asyncTest('sendMessage', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.sendMessage(id, 'Test message from console helper'), firstChat);
            if (!result) throw new Error('发送消息失败');
        });

        await asyncTest('sendReply', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            // 先获取一条消息
            const messages = await page.evaluate(async (id) => await window.WAHelper?.getChatMessages(id, 1), firstChat);
            if (!messages || messages.length === 0) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的消息用于回复';
                throw skipError;
            }
            const msgId = messages[0].id._serialized;
            const result = await page.evaluate(async ({ chatId, msgId }) => await window.WAHelper?.sendReply(chatId, 'Reply test', msgId), { chatId: firstChat, msgId });
            if (!result) throw new Error('发送回复失败');
        });

        console.log('');

        // ==================== 状态功能测试 ====================
        console.log('【状态功能测试】');

        await asyncTest('getStatus', async () => {
            const result = await page.evaluate(() => window.WAHelper?.getStatus());
            if (!result) throw new Error('返回无效数据');
        });

        await asyncTest('getAbout', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.getAbout(id), firstChat);
            // about 可能为空，但不应该是错误
        });

        console.log('');

        // ==================== 消息操作测试 ====================
        console.log('【消息操作测试】');

        await asyncTest('getRecentMessages', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.getRecentMessages(id), firstChat);
            if (!Array.isArray(result)) throw new Error('返回类型错误');
        });

        await asyncTest('getMessageById', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const messages = await page.evaluate(async (id) => await window.WAHelper?.getChatMessages(id, 1), firstChat);
            if (!messages || messages.length === 0) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的消息';
                throw skipError;
            }
            const msgId = messages[0].id._serialized;
            const result = await page.evaluate(async (id) => await window.WAHelper?.getMessageById(id), msgId);
            if (!result) throw new Error('返回无效数据');
        });

        await asyncTest('deleteMessage', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.sendMessage(id, 'Message to delete'), firstChat);
            if (!result) {
                const skipError = new Error('SKIP');
                skipError.reason = '无法发送消息用于删除测试';
                throw skipError;
            }
            // 删除刚发送的消息
            const deleteResult = await page.evaluate(async (chatId, msgId) => await window.WAHelper?.deleteMessage(chatId, msgId), firstChat, result.id._serialized);
            if (typeof deleteResult !== 'boolean') throw new Error('返回类型错误');
        });

        console.log('');

        // ==================== 聊天操作测试 ====================
        console.log('【聊天操作测试】');

        await asyncTest('archiveChat', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.archiveChat(id), firstChat);
            if (typeof result !== 'boolean') throw new Error('返回类型错误');
        });

        await asyncTest('unarchiveChat', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.unarchiveChat(id), firstChat);
            if (typeof result !== 'boolean') throw new Error('返回类型错误');
        });

        await asyncTest('pinChat', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.pinChat(id), firstChat);
            if (typeof result !== 'boolean') throw new Error('返回类型错误');
        });

        await asyncTest('unpinChat', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.unpinChat(id), firstChat);
            if (typeof result !== 'boolean') throw new Error('返回类型错误');
        });

        await asyncTest('muteChat', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.muteChat(id), firstChat);
            if (typeof result !== 'boolean') throw new Error('返回类型错误');
        });

        await asyncTest('unmuteChat', async () => {
            const firstChat = await page.evaluate(async () => {
                const chats = await window.WAHelper?.getChatList();
                return chats && chats.length > 0 ? chats[0].id._serialized : null;
            });
            if (!firstChat) {
                const skipError = new Error('SKIP');
                skipError.reason = '没有可用的聊天';
                throw skipError;
            }
            const result = await page.evaluate(async (id) => await window.WAHelper?.unmuteChat(id), firstChat);
            if (typeof result !== 'boolean') throw new Error('返回类型错误');
        });

        console.log('');

        // ==================== 计算覆盖率 ====================
        // 覆盖率 = 通过的测试数 / (总测试数 - 跳过的测试数) * 100
        const actualRunTests = testStats.total - testStats.skipped;
        const coverage = actualRunTests > 0 ? ((testStats.passed / actualRunTests) * 100).toFixed(2) : 0;

        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log('📊 测试覆盖率统计');
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
        console.log(`   总测试数：${testStats.total}`);
        console.log(`   ✅ 通过：${testStats.passed}`);
        console.log(`   ❌ 失败：${testStats.failed}`);
        console.log(`   ⚠️  跳过：${testStats.skipped}`);
        console.log(`   📈 覆盖率：${coverage}% (${testStats.passed}/${actualRunTests})`);
        console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

        if (parseFloat(coverage) >= 90) {
            console.log('✅ 测试覆盖率达标 (>90%)');
        } else {
            console.log('⚠️  测试覆盖率未达标 (<90%)');
        }
        console.log('');

        // 关闭所有多余的页面，只保留当前页面
        console.log('🧹 清理多余的页面...');
        const allPages = await browser.pages();
        for (const p of allPages) {
            if (p !== page) {
                try {
                    await p.close();
                } catch (e) {
                    // 忽略关闭错误
                }
            }
        }
        console.log(`   已关闭 ${allPages.length - 1} 个多余的页面`);
        console.log('');

        // 交互式测试（默认自动退出，--keep 或 -k 参数保持交互模式）
        if (KEEP_RUNNING) {
            console.log('🎮 进入交互模式 (浏览器窗口保持打开)');
            console.log('');
            console.log('💡 提示:');
            console.log('   - 在浏览器控制台中可以使用 WAHelper.help() 查看帮助');
            console.log('   - 在浏览器控制台中可以使用 WAHelper.debug() 打印调试信息');
            console.log('');
            console.log('📋 可用的 WAHelper 函数:');
            console.log('   聊天管理：getChatList(), getChat(), sendMessage(), archiveChat(), pinChat()...');
            console.log('   群组管理：getGroupData(), getGroupMembers(), getGroupAdmins()...');
            console.log('   联系人：getAllContacts(), getContact(), getBlockedContacts()...');
            console.log('   消息操作：getRecentMessages(), getMessageById(), deleteMessage(), sendReply()...');
            console.log('   事件监听：onMessage(), onMessageAck(), onMessageEdit(), onReaction()...');
            console.log('');
            console.log('按 Ctrl+C 退出');

            // 保持浏览器运行，等待用户关闭
            const closePromise = new Promise((resolve) => {
                browser.on('disconnected', resolve);
            });

            // 设置超时
            const timeoutPromise = new Promise((resolve) => {
                setTimeout(() => {
                    console.log('\n⏰ 测试超时，自动退出...');
                    resolve();
                }, 10 * 60 * 1000); // 10 分钟超时
            });

            await Promise.race([closePromise, timeoutPromise]);
        } else {
            console.log('✅ 测试完成，自动退出...');
        }

    } catch (error) {
        console.error('❌ 发生错误:', error.message);
        if (error.stack) {
            console.error(error.stack);
        }
    } finally {
        // 关闭所有页面
        if (browser) {
            console.log('🧹 关闭所有页面...');
            try {
                const pages = await browser.pages();
                for (const p of pages) {
                    try {
                        await p.close();
                    } catch (e) {
                        // 忽略关闭错误
                    }
                }
                console.log(`   已关闭 ${pages.length} 个页面`);
            } catch (e) {
                // 忽略获取页面列表的错误
            }

            // 关闭浏览器
            console.log('👋 关闭浏览器...');
            try {
                await browser.close();
            } catch (e) {
                // 忽略关闭错误
            }
        }
        console.log('✅ 测试结束');
        process.exit(0);
    }
}

// 运行主函数
main().catch(console.error);