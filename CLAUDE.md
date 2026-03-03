# CLAUDE.md

此文件为 CLA Code (claude.ai/code) 在此代码库中工作时提供指导。

## 项目概述

whatsapp-web.js 是一个通过 WhatsApp Web 浏览器 API 进行交互的 WhatsApp API 客户端。该库通过 Puppeteer 启动 WhatsApp Web 浏览器应用，访问其内部功能。

**重要提示**: 此项目不保证完全安全，WhatsApp 不允许机器人或非官方客户端。

## 开发命令

```bash
# 安装依赖
npm install

# 运行测试 (需要配置测试会话)
npm test

# 运行单个测试
npm run test-single

# 运行 Lint
./node_modules/.bin/eslint .

# 启动交互式 Shell
npm run shell

# 生成文档
npm run generate-docs
```

## 测试配置

测试需要配置环境变量 (`tests/README.md`)：

- `WWEBJS_TEST_SESSION`: JSON 格式的认证会话
- `WWEBJS_TEST_CLIENT_ID`: 本地文件认证的 clientId
- `WWEBJS_TEST_REMOTE_ID`: 用于发送消息的 WhatsApp ID
- `WWEBJS_TEST_MD=1`: 如果启用多设备

## 代码架构

### 目录结构
```
src/
├── Client.js              # 主客户端类，核心 API
├── authStrategies/        # 认证策略
│   ├── BaseAuthStrategy.js
│   ├── NoAuth.js          # 无认证 (默认)
│   ├── LocalAuth.js       # 本地目录认证
│   └── RemoteAuth.js      # 远程数据库认证
├── structures/            # WhatsApp 实体结构
│   ├── Chat.js            # 聊天
│   ├── Message.js         # 消息
│   ├── Contact.js         # 联系人
│   ├── GroupChat.js       # 群组聊天
│   └── ...
├── factories/             # 实体工厂
│   ├── ChatFactory.js
│   └── ContactFactory.js
├── util/                  # 工具类
│   ├── Constants.js       # 常量定义 (Events, MessageTypes 等)
│   ├── Util.js            # 通用工具方法
│   ├── Puppeteer.js       # Puppeteer 工具
│   ├── InterfaceController.js
│   └── Injected/          # 注入到页面的脚本
└── webCache/              # Web 版本缓存策略
```

### 核心模块

**Client.js** - 主要入口点
- 管理 Puppeteer 浏览器实例
- 处理认证流程 (QR 码/配对码)
- 发射事件 (qr, ready, message 等)
- 提供 WhatsApp 功能 API

**认证策略** (`src/authStrategies/`)
- 所有策略继承 `BaseAuthStrategy`
- 实现 `setup()`, `beforeBrowserInitialized()`, `logout()` 方法
- `LocalAuth`: 使用文件系统存储会话 (`.wwebjs_auth/`)
- `RemoteAuth`: 使用远程数据库存储，支持备份同步

**Structures** (`src/structures/`)
- 所有结构继承 `Base` 类
- 封装 WhatsApp Web 内部对象
- 提供高级 API (sendMessage, getChat 等)

### 事件系统

主要事件定义在 `src/util/Constants.js`:
- `QR_RECEIVED`: 收到二维码
- `CODE_RECEIVED`: 收到配对码
- `AUTHENTICATED`: 认证成功
- `AUTHENTICATION_FAILURE`: 认证失败
- `READY`: 客户端就绪
- `MESSAGE_RECEIVED`: 收到消息
- `GROUP_JOIN` / `GROUP_LEAVE`: 群组成员变动
- `DISCONNECTED`: 客户端断开

### 关键常量

`src/util/Constants.js` 导出:
- `Events`: 所有事件类型
- `MessageTypes`: 消息类型 (TEXT, IMAGE, VIDEO 等)
- `Status`: 客户端状态 (INITIALIZING, AUTHENTICATING, READY)
- `DefaultOptions`: 默认配置

## 使用模式

### 基本用法
```javascript
const { Client, LocalAuth } = require('whatsapp-web.js');

const client = new Client({
    authStrategy: new LocalAuth({ clientId: 'my-session' }),
    puppeteer: { headless: true }
});

client.on('qr', (qr) => console.log('QR:', qr));
client.on('ready', () => console.log('Ready!'));
client.on('message', (msg) => msg.reply('pong'));

client.initialize();
```

### 会话管理
- 会话数据存储在 `.wwebjs_auth/session-{clientId}/`
- `LocalAuth` 自动管理 Puppeteer 的 `userDataDir`
- 重启时自动恢复会话

## 外部资源

- [官方文档](https://docs.wwebjs.dev/)
- [使用指南](https://guide.wwebjs.dev/guide)
- [Discord 社区](https://discord.gg/H7DqQs4)
