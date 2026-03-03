/**
 * WhatsApp Web 浏览器控制台辅助工具 v2.0
 *
 * 使用方法：
 * 1. 打开 WhatsApp Web (https://web.whatsapp.com)
 * 2. 打开浏览器控制台 (F12)
 * 3. 复制本文件内容粘贴到控制台中运行
 * 4. 使用 WAHelper.方法名 () 调用各种功能
 *
 * @example
 * WAHelper.getChatList()                    // 获取聊天列表
 * WAHelper.sendMessage('123456789', 'Hello') // 发送消息
 * WAHelper.getChat('123456789')             // 获取聊天详情
 */
(function () {
  'use strict';

  // 防止重复注入
  if (window.WAHelper) {
    console.log('[WAHelper] Already loaded, skipping...');
    return;
  }

  console.log('[WAHelper] Loading console helper tools...');

  // ========== 内部工具函数 ==========

  const waitFor = (condition, timeout = 10000) => {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();
      const interval = setInterval(() => {
        if (condition()) {
          clearInterval(interval);
          resolve();
        } else if (Date.now() - startTime > timeout) {
          clearInterval(interval);
          reject(new Error('等待超时'));
        }
      }, 100);
    });
  };

  const waitForRequire = async () => {
    if (window.require) return;
    await waitFor(() => window.require, 10000);
  };

  const getModule = (moduleName) => {
    try {
      return window.require(moduleName);
    } catch (e) {
      console.warn(`[WAHelper] 无法获取模块：${moduleName}`);
      return null;
    }
  };

  const getChat = async (chatId, createIfNotExists = false) => {
    const Chat = getModule('WAWebCollections')?.Chat;
    if (!Chat) return null;

    let chat = Chat.get(chatId);

    if (!chat && createIfNotExists) {
      const Contact = getModule('WAWebCollections')?.Contact;
      if (Contact) {
        const contact = Contact.get(chatId);
        if (contact) {
          const getChatFunc = getModule('WAWebChatGetters')?.getChat;
          if (getChatFunc) {
            chat = await getChatFunc(contact);
          }
        }
      }
    }

    return chat;
  };

  const serializeChat = (chat) => {
    if (!chat) return null;
    const serialized = chat.serialize?.() || {};
    return {
      id: chat.id?._serialized || serialized.id,
      name: chat.name || chat.formattedTitle || serialized.name,
      unreadCount: chat.unreadCount || 0,
      timestamp: chat.t || serialized.t,
      isGroup: chat.isGroup || false,
      isMuted: chat.muteExpiration !== 0 || chat.isAutoMuted || false,
      isArchive: chat.archive || false,
      pinned: chat.pinned || false,
      isReadOnly: chat.isReadOnly || false,
      isLocked: chat.isLocked || false,
    };
  };

  const serializeMessage = (msg) => {
    if (!msg) return null;
    const serialized = msg.serialize?.() || {};
    return {
      id: msg.id?._serialized || serialized.id,
      from: msg.from?._serialized || serialized.from,
      to: msg.to?._serialized || serialized.to,
      author: msg.author?._serialized || serialized.author,
      body: msg.body || serialized.body,
      type: msg.type || serialized.type,
      timestamp: msg.t || serialized.t,
      fromMe: msg.fromMe || serialized.fromMe,
      ack: msg.ack || serialized.ack,
      chatId: msg.chat?.id?._serialized || serialized.chatId,
      hasMedia: msg.hasMedia || serialized.hasMedia || false,
      isForwarded: msg.isForwarded || serialized.isForwarded || false,
      forwardingScore: msg.forwardingScore || 0,
      isStarred: msg.isStarred || serialized.star || false,
      isEphemeral: msg.isEphemeral || serialized.isEphemeral || false,
      duration: msg.duration || serialized.duration,
    };
  };

  // ========== 公共 API ==========

  window.WAHelper = {
    version: '2.0.0',

    isReady: () => !!window.require,

    waitUntilReady: async () => {
      console.log('[WAHelper] 等待 WhatsApp Web 准备就绪...');
      await waitForRequire();
      console.log('[WAHelper] 准备就绪!');
      return true;
    },

    // ==================== 聊天管理 ====================

    getChatList: () => {
      const Chat = getModule('WAWebCollections')?.Chat;
      if (!Chat) return [];
      return Chat.models.map(chat => serializeChat(chat));
    },

    getChat: async (chatId) => {
      const chat = await getChat(chatId);
      return serializeChat(chat);
    },

    getChatById: async (chatId, options = {}) => {
      const chat = await getChat(chatId, options.createIfNotExists);
      if (!chat) return null;
      return options.getAsModel !== false ? serializeChat(chat) : chat;
    },

    searchChat: (query) => {
      const Chat = getModule('WAWebCollections')?.Chat;
      if (!Chat) return [];
      return Chat.models
        .filter(chat => {
          const name = chat.name || chat.formattedTitle || '';
          return name.toLowerCase().includes(query.toLowerCase());
        })
        .map(chat => serializeChat(chat));
    },

    getUnreadChats: () => {
      const Chat = getModule('WAWebCollections')?.Chat;
      if (!Chat) return [];
      return Chat.models
        .filter(chat => chat.unreadCount > 0 && !chat.archive)
        .map(chat => serializeChat(chat));
    },

    getPinnedChats: () => {
      const Chat = getModule('WAWebCollections')?.Chat;
      if (!Chat) return [];
      return Chat.models.filter(chat => chat.pinned).map(chat => serializeChat(chat));
    },

    getArchivedChats: () => {
      const Chat = getModule('WAWebCollections')?.Chat;
      if (!Chat) return [];
      return Chat.models.filter(chat => chat.archive).map(chat => serializeChat(chat));
    },

    sendSeen: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };

        getModule('WAWebStreamModel')?.Stream?.markAvailable();
        await getModule('WAWebUpdateUnreadChatAction')?.sendSeen({ chat, threadId: undefined });
        getModule('WAWebStreamModel')?.Stream?.markUnavailable();

        return { success: true };
      } catch (error) {
        console.error('[WAHelper] sendSeen 错误:', error);
        return { success: false, error: error.message };
      }
    },

    markChatUnread: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await getModule('WAWebMarkChatUnreadAction')?.markChatUnread(chat);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] markChatUnread 错误:', error);
        return { success: false, error: error.message };
      }
    },

    archiveChat: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await getModule('WAWebArchiveChatAction')?.archiveChat(chat);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] archiveChat 错误:', error);
        return { success: false, error: error.message };
      }
    },

    unarchiveChat: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await getModule('WAWebArchiveChatAction')?.unarchiveChat(chat);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] unarchiveChat 错误:', error);
        return { success: false, error: error.message };
      }
    },

    pinChat: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await getModule('WAWebPinChatAction')?.pinChat(chat);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] pinChat 错误:', error);
        return { success: false, error: error.message };
      }
    },

    unpinChat: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await getModule('WAWebPinChatAction')?.unpinChat(chat);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] unpinChat 错误:', error);
        return { success: false, error: error.message };
      }
    },

    muteChat: async (chatId, unmuteDate) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        const muteExpiration = unmuteDate ? Math.floor(unmuteDate.getTime() / 1000) : -1;
        await getModule('WAWebMuteChatAction')?.muteChat(chat, muteExpiration);
        return { success: true, isMuted: true, muteExpiration };
      } catch (error) {
        console.error('[WAHelper] muteChat 错误:', error);
        return { success: false, error: error.message };
      }
    },

    unmuteChat: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await getModule('WAWebMuteChatAction')?.unmuteChat(chat);
        return { success: true, isMuted: false, muteExpiration: 0 };
      } catch (error) {
        console.error('[WAHelper] unmuteChat 错误:', error);
        return { success: false, error: error.message };
      }
    },

    deleteChat: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await getModule('WAWebDeleteChatAction')?.deleteChat(chat);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] deleteChat 错误:', error);
        return { success: false, error: error.message };
      }
    },

    clearChat: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await chat.msgs?.clear();
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] clearChat 错误:', error);
        return { success: false, error: error.message };
      }
    },

    // ==================== 群聊管理 ====================

    getGroupMetadata: async (groupId) => {
      const chat = await getChat(groupId);
      if (!chat || !chat.groupMetadata) return null;
      return chat.groupMetadata.serialize?.() || null;
    },

    getGroupMembers: async (groupId) => {
      const metadata = await WAHelper.getGroupMetadata(groupId);
      if (!metadata || !metadata.participants) return [];
      return metadata.participants.map(p => ({
        id: p.id?._serialized || p.id,
        isAdmin: p.isAdmin || false,
        isSuperAdmin: p.isSuperAdmin || false,
      }));
    },

    getGroupAdmins: async (groupId) => {
      const members = await WAHelper.getGroupMembers(groupId);
      return members.filter(m => m.isAdmin || m.isSuperAdmin);
    },

    setGroupSubject: async (groupId, subject) => {
      try {
        const chat = await getChat(groupId);
        if (!chat || !chat.isGroup) return { success: false, error: '不是群聊' };
        await getModule('WAWebGroupManagementAction')?.setGroupSubject(chat, subject);
        return { success: true, subject };
      } catch (error) {
        console.error('[WAHelper] setGroupSubject 错误:', error);
        return { success: false, error: error.message };
      }
    },

    setGroupDescription: async (groupId, description) => {
      try {
        const chat = await getChat(groupId);
        if (!chat || !chat.isGroup) return { success: false, error: '不是群聊' };
        await getModule('WAWebGroupManagementAction')?.setGroupDescription(chat, description);
        return { success: true, description };
      } catch (error) {
        console.error('[WAHelper] setGroupDescription 错误:', error);
        return { success: false, error: error.message };
      }
    },

    addGroupParticipants: async (groupId, participantIds) => {
      try {
        const chat = await getChat(groupId);
        if (!chat || !chat.isGroup) return { success: false, error: '不是群聊' };
        const createWid = getModule('WAWebWidFactory')?.createWid;
        const participants = participantIds.map(id => createWid(id)).filter(Boolean);
        const result = await getModule('WAWebGroupParticipantsAction')?.addGroupParticipants(chat, participants);
        return { success: true, result };
      } catch (error) {
        console.error('[WAHelper] addGroupParticipants 错误:', error);
        return { success: false, error: error.message };
      }
    },

    removeGroupParticipants: async (groupId, participantIds) => {
      try {
        const chat = await getChat(groupId);
        if (!chat || !chat.isGroup) return { success: false, error: '不是群聊' };
        const createWid = getModule('WAWebWidFactory')?.createWid;
        const participants = participantIds.map(id => createWid(id)).filter(Boolean);
        const result = await getModule('WAWebGroupParticipantsAction')?.removeGroupParticipants(chat, participants);
        return { success: true, result };
      } catch (error) {
        console.error('[WAHelper] removeGroupParticipants 错误:', error);
        return { success: false, error: error.message };
      }
    },

    promoteGroupParticipant: async (groupId, participantId) => {
      try {
        const chat = await getChat(groupId);
        if (!chat || !chat.isGroup) return { success: false, error: '不是群聊' };
        const createWid = getModule('WAWebWidFactory')?.createWid;
        await getModule('WAWebGroupParticipantsAction')?.promoteGroupParticipant(chat, createWid(participantId));
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] promoteGroupParticipant 错误:', error);
        return { success: false, error: error.message };
      }
    },

    demoteGroupParticipant: async (groupId, participantId) => {
      try {
        const chat = await getChat(groupId);
        if (!chat || !chat.isGroup) return { success: false, error: '不是群聊' };
        const createWid = getModule('WAWebWidFactory')?.createWid;
        await getModule('WAWebGroupParticipantsAction')?.demoteGroupParticipant(chat, createWid(participantId));
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] demoteGroupParticipant 错误:', error);
        return { success: false, error: error.message };
      }
    },

    leaveGroup: async (groupId) => {
      try {
        const chat = await getChat(groupId);
        if (!chat || !chat.isGroup) return { success: false, error: '不是群聊' };
        await getModule('WAWebGroupManagementAction')?.leaveGroup(chat);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] leaveGroup 错误:', error);
        return { success: false, error: error.message };
      }
    },

    // ==================== 消息管理 ====================

    getMessages: async (chatId, count = 20) => {
      const chat = await getChat(chatId);
      if (!chat || !chat.msgs) return [];
      return chat.msgs.models.slice(-count).map(msg => serializeMessage(msg));
    },

    getMessage: (msgId) => {
      const Msg = getModule('WAWebCollections')?.Msg;
      if (!Msg) return null;
      return serializeMessage(Msg.get(msgId));
    },

    getMessageById: async (msgId) => {
      const Msg = getModule('WAWebCollections')?.Msg;
      if (!Msg) return null;
      let msg = Msg.get(msgId);
      if (!msg) {
        const result = await Msg.getMessagesById?.([msgId]);
        msg = result?.messages?.[0];
      }
      return serializeMessage(msg);
    },

    loadEarlierMessages: async (chatId, count = 20) => {
      try {
        const chat = await getChat(chatId);
        if (!chat || !chat.msgs) return [];
        const loadedMessages = await getModule('WAWebChatLoadMessages')?.loadEarlierMsgs(chat, chat.msgs);
        if (!loadedMessages) return [];
        return loadedMessages.slice(0, count).map(msg => serializeMessage(msg));
      } catch (error) {
        console.error('[WAHelper] loadEarlierMessages 错误:', error);
        return [];
      }
    },

    sendMessage: async (chatId, text, options = {}) => {
      try {
        const chat = await getChat(chatId, true);
        if (!chat) return { success: false, error: '聊天不存在' };

        let quotedMsgOptions = {};
        if (options.quotedMessageId) {
          const Msg = getModule('WAWebCollections')?.Msg;
          let quotedMessage = Msg?.get(options.quotedMessageId);
          if (!quotedMessage && Msg?.getMessagesById) {
            const result = await Msg.getMessagesById([options.quotedMessageId]);
            quotedMessage = result?.messages?.[0];
          }
          if (quotedMessage) {
            const ReplyUtils = getModule('WAWebMsgReply');
            const canReply = ReplyUtils
              ? ReplyUtils.canReplyMsg(quotedMessage.unsafe?.())
              : quotedMessage.canReply?.();
            if (canReply) {
              quotedMsgOptions = quotedMessage.msgContextInfo?.(chat) || {};
            }
          }
        }

        if (options.mentionedJidList) {
          const createWid = getModule('WAWebWidFactory')?.createWid;
          options.mentionedJidList = options.mentionedJidList.map(id => createWid(id)).filter(Boolean);
        }

        const { getMaybeMeLidUser, getMaybeMePnUser } = getModule('WAWebUserPrefsMeUser') || {};
        const lidUser = getMaybeMeLidUser?.();
        const meUser = getMaybeMePnUser?.();
        const newId = await getModule('WAWebMsgKey')?.newId?.();
        const from = chat.id.isLid?.() ? lidUser : meUser;

        const newMsgKey = new (getModule('WAWebMsgKey'))({ from, to: chat.id, id: newId, selfDir: 'out' });
        const ephemeralFields = getModule('WAWebGetEphemeralFieldsMsgActionsUtils')?.getEphemeralFields(chat) || {};

        const message = {
          ...options,
          id: newMsgKey,
          ack: 0,
          body: text || '',
          from,
          to: chat.id,
          local: true,
          self: 'out',
          t: Math.floor(Date.now() / 1000),
          isNewMsg: true,
          type: 'chat',
          ...ephemeralFields,
          ...quotedMsgOptions,
        };

        const [msgPromise, sendMsgResultPromise] = getModule('WAWebSendMsgChatAction')
          ?.addAndSendMsgToChat(chat, message) || [];

        if (!msgPromise) return { success: false, error: '发送失败' };

        await msgPromise;
        if (options.waitUntilMsgSent) await sendMsgResultPromise;

        const sentMsg = getModule('WAWebCollections')?.Msg?.get(newMsgKey._serialized);
        return {
          success: true,
          messageId: newMsgKey._serialized,
          timestamp: message.t,
          message: serializeMessage(sentMsg),
        };
      } catch (error) {
        console.error('[WAHelper] sendMessage 错误:', error);
        return { success: false, error: error.message };
      }
    },

    replyMessage: async (msgId, text, options = {}) => {
      return WAHelper.sendMessage(options.chatId, text, { ...options, quotedMessageId: msgId });
    },

    markAsRead: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        await getModule('WAWebChatMarkReadAction')?.markRead({ chat, markAll: true });
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] markAsRead 错误:', error);
        return { success: false, error: error.message };
      }
    },

    forwardMessage: async (chatId, msgId) => {
      try {
        const Msg = getModule('WAWebCollections')?.Msg;
        let msg = Msg?.get(msgId) || (await Msg.getMessagesById?.([msgId]))?.messages?.[0];
        if (!msg) return { success: false, error: '消息不存在' };

        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };

        const result = await getModule('WAWebChatForwardMessage')
          ?.forwardMessages({ chat, msgs: [msg], multicast: true, includeCaption: true });
        return { success: true, result };
      } catch (error) {
        console.error('[WAHelper] forwardMessage 错误:', error);
        return { success: false, error: error.message };
      }
    },

    editMessage: async (msgId, newContent, options = {}) => {
      try {
        const Msg = getModule('WAWebCollections')?.Msg;
        const msg = Msg?.get(msgId);
        if (!msg) return { success: false, error: '消息不存在' };
        await getModule('WAWebSendMessageEditAction')?.sendMessageEdit(msg, newContent, options);
        return { success: true, messageId: msgId };
      } catch (error) {
        console.error('[WAHelper] editMessage 错误:', error);
        return { success: false, error: error.message };
      }
    },

    deleteMessage: async (chatId, msgId, onlyLocal = false) => {
      try {
        const Msg = getModule('WAWebCollections')?.Msg;
        const msg = Msg?.get(msgId);
        if (!msg) return { success: false, error: '消息不存在' };

        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };

        await getModule('WAWebChatDeleteMessageAction')
          ?.deleteMessages({ chat, messages: [msg], onlyLocal });
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] deleteMessage 错误:', error);
        return { success: false, error: error.message };
      }
    },

    unpinMessage: async (msgId) => {
      try {
        const Msg = getModule('WAWebCollections')?.Msg;
        const msg = Msg?.get(msgId);
        if (!msg) return { success: false, error: '消息不存在' };
        const result = await msg.unpin?.();
        return { success: result !== false };
      } catch (error) {
        console.error('[WAHelper] unpinMessage 错误:', error);
        return { success: false, error: error.message };
      }
    },

    sendReaction: async (msgId, reaction) => {
      try {
        const Msg = getModule('WAWebCollections')?.Msg;
        const msg = Msg?.get(msgId);
        if (!msg) return { success: false, error: '消息不存在' };
        await msg.react?.(reaction);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] sendReaction 错误:', error);
        return { success: false, error: error.message };
      }
    },

    getQuotedMessage: async (msgId) => {
      const Msg = getModule('WAWebCollections')?.Msg;
      const msg = Msg?.get(msgId);
      if (!msg) return null;
      const quotedMsg = await msg.getQuotedMsg?.();
      return serializeMessage(quotedMsg);
    },

    downloadMedia: async (msgId) => {
      try {
        const Msg = getModule('WAWebCollections')?.Msg;
        const msg = Msg?.get(msgId);
        if (!msg || !msg.hasMedia) return null;
        return await msg.downloadMedia?.();
      } catch (error) {
        console.error('[WAHelper] downloadMedia 错误:', error);
        return null;
      }
    },

    // ==================== 联系人管理 ====================

    getContact: (contactId) => {
      try {
        const WidFactory = window.require('WAWebWidFactory');
        const ContactCollection = window.require('WAWebCollections').Contact;

        // 使用 WidFactory.createWid 创建 Wid 对象
        const wid = WidFactory.createWid(contactId);
        const contact = ContactCollection.get(wid);

        if (!contact) return null;

        return {
          id: contact.id?._serialized || contact.id?.user,
          number: contact.userid || contact.phoneNumber,
          name: contact.name || contact.pushName,
          shortName: contact.shortName || null,
          formattedName: contact.formattedName || null,
          pushname: contact.pushname || contact.pushName,
          isUser: contact.isUser || false,
          isGroup: contact.isGroup || false,
          isMe: contact.isMe || false,
          isWAContact: contact.isWAContact || false,
          isBusiness: contact.isBusiness || false,
          profilePicThumb: contact.profilePicThumb?.eurl || null,
          status: contact.status || null,
          verifiedName: contact.verifiedName || null,
        };
      } catch (e) {
        console.error('[WAHelper] 获取联系人失败:', e.message);
        return null;
      }
    },

    getProfilePicUrl: (contactId) => {
      try {
        const WidFactory = window.require('WAWebWidFactory');
        const ContactCollection = window.require('WAWebCollections').Contact;
        const wid = WidFactory.createWid(contactId);
        const contact = ContactCollection.get(wid);
        return contact?.profilePicThumb?.eurl || contact?.profilePicThumb?.url || null;
      } catch (e) {
        console.error('[WAHelper] 获取头像失败:', e.message);
        return null;
      }
    },

    getContactStatus: (contactId) => {
      try {
        const WidFactory = window.require('WAWebWidFactory');
        const ContactCollection = window.require('WAWebCollections').Contact;
        const wid = WidFactory.createWid(contactId);
        return ContactCollection.get(wid)?.status || null;
      } catch (e) {
        console.error('[WAHelper] 获取状态失败:', e.message);
        return null;
      }
    },

    getAllContacts: () => {
      try {
        const ContactCollection = window.require('WAWebCollections').Contact;
        const models = ContactCollection.getModelsArray ? ContactCollection.getModelsArray() : ContactCollection.models || [];

        if (!Array.isArray(models)) {
          console.error('[WAHelper] Contact.getModelsArray() 返回的不是数组');
          return [];
        }

        return models
          .filter(c => c.isUser && !c.isMe)
          .map(contact => ({
            id: contact.id?._serialized || contact.id?.user,
            name: contact.name || contact.pushName,
            formattedName: contact.formattedName || null,
            profilePicThumb: contact.profilePicThumb?.eurl || null,
            isWAContact: contact.isWAContact || false,
          }));
      } catch (e) {
        console.error('[WAHelper] 获取所有联系人失败:', e.message);
        return [];
      }
    },

    getMyContacts: () => {
      try {
        const ContactCollection = window.require('WAWebCollections').Contact;
        const models = ContactCollection.getModelsArray ? ContactCollection.getModelsArray() : ContactCollection.models || [];

        if (!Array.isArray(models)) {
          console.error('[WAHelper] Contact.getModelsArray() 返回的不是数组');
          return [];
        }

        return models
          .filter(c => c.isUser && !c.isMe && c.isWAContact)
          .map(contact => ({
            id: contact.id?._serialized || contact.id?.user,
            name: contact.name || contact.pushName,
            formattedName: contact.formattedName || null,
            profilePicThumb: contact.profilePicThumb?.eurl || null,
          }));
      } catch (e) {
        console.error('[WAHelper] 获取我的联系人失败:', e.message);
        return [];
      }
    },

    blockContact: async (contactId) => {
      try {
        const Contact = getModule('WAWebCollections')?.Contact;
        const contact = Contact?.get(contactId);
        if (!contact) return { success: false, error: '联系人不存在' };
        await getModule('WAWebBlockContactAction')?.blockContact(contact);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] blockContact 错误:', error);
        return { success: false, error: error.message };
      }
    },

    unblockContact: async (contactId) => {
      try {
        const Contact = getModule('WAWebCollections')?.Contact;
        const contact = Contact?.get(contactId);
        if (!contact) return { success: false, error: '联系人不存在' };
        await getModule('WAWebBlockContactAction')?.unblockContact(contact);
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] unblockContact 错误:', error);
        return { success: false, error: error.message };
      }
    },

    // ==================== 状态/在线 ====================

    sendPresenceAvailable: async () => {
      try {
        await getModule('WAWebPresence')?.sendPresenceAvailable();
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] sendPresenceAvailable 错误:', error);
        return { success: false, error: error.message };
      }
    },

    sendPresenceUnavailable: async () => {
      try {
        await getModule('WAWebPresence')?.sendPresenceUnavailable();
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] sendPresenceUnavailable 错误:', error);
        return { success: false, error: error.message };
      }
    },

    sendStateTyping: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        getModule('WAWebStreamModel')?.Stream?.markAvailable();
        await getModule('WAWebSendChatStateAction')?.sendChatState(chat, 'typing');
        getModule('WAWebStreamModel')?.Stream?.markUnavailable();
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] sendStateTyping 错误:', error);
        return { success: false, error: error.message };
      }
    },

    sendStateRecording: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        getModule('WAWebStreamModel')?.Stream?.markAvailable();
        await getModule('WAWebSendChatStateAction')?.sendChatState(chat, 'recording');
        getModule('WAWebStreamModel')?.Stream?.markUnavailable();
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] sendStateRecording 错误:', error);
        return { success: false, error: error.message };
      }
    },

    clearState: async (chatId) => {
      try {
        const chat = await getChat(chatId);
        if (!chat) return { success: false, error: '聊天不存在' };
        getModule('WAWebStreamModel')?.Stream?.markAvailable();
        await getModule('WAWebSendChatStateAction')?.sendChatState(chat, 'stop');
        getModule('WAWebStreamModel')?.Stream?.markUnavailable();
        return { success: true };
      } catch (error) {
        console.error('[WAHelper] clearState 错误:', error);
        return { success: false, error: error.message };
      }
    },

    setStatus: async (status) => {
      try {
        await getModule('WAWebUserStatus')?.setStatus(status);
        return { success: true, status };
      } catch (error) {
        console.error('[WAHelper] setStatus 错误:', error);
        return { success: false, error: error.message };
      }
    },

    // ==================== 工具方法 ====================

    getConnectionState: () => {
      const Socket = getModule('WAWebSocketModel')?.Socket;
      return Socket?.state || 'unknown';
    },

    getMe: () => {
      const { getMaybeMePnUser } = getModule('WAWebUserPrefsMeUser') || {};
      return getMaybeMePnUser?.()?._serialized || null;
    },

    getWid: () => {
      const { getMaybeMePnUser } = getModule('WAWebUserPrefsMeUser') || {};
      return getMaybeMePnUser?.();
    },

    getWWebVersion: () => {
      const versionElements = document.querySelector('[data-version]');
      if (versionElements) {
        const versions = versionElements.children;
        if (versions.length > 0) {
          return versions[0]?.getAttribute('data-version') || 'unknown';
        }
      }
      return 'unknown';
    },

    generateId: (length = 32) => {
      const buffer = new Uint8Array(length);
      window.crypto.getRandomValues(buffer);
      let binary = '';
      for (let i = 0; i < buffer.length; i++) {
        binary += String.fromCharCode(buffer[i]);
      }
      return window.btoa(binary);
    },

    arrayBufferToBase64: (buffer) => {
      let binary = '';
      const bytes = new Uint8Array(buffer);
      for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
      }
      return window.btoa(binary);
    },

    compareWwebVersions: (lOperand, operator, rOperand) => {
      if (!['>', '>=', '<', '<=', '='].includes(operator)) {
        throw new Error('Invalid comparison operator');
      }
      lOperand = lOperand.replace(/-beta$/, '');
      rOperand = rOperand.replace(/-beta$/, '');
      while (lOperand.length !== rOperand.length) {
        lOperand.length > rOperand.length
          ? (rOperand = [...rOperand, '0'])
          : (lOperand = [...lOperand, '0']);
      }
      lOperand = Number(lOperand.replaceAll('.', ''));
      rOperand = Number(rOperand.replaceAll('.', ''));
      return operator === '>' ? lOperand > rOperand
        : operator === '>=' ? lOperand >= rOperand
        : operator === '<' ? lOperand < rOperand
        : operator === '<=' ? lOperand <= rOperand
        : operator === '=' ? lOperand === rOperand
        : false;
    },

    // ==================== 事件监听 ====================

    /**
     * 监听新消息
     * @param {Function} callback - 回调函数，接收消息对象
     * @param {Object} options - 选项
     * @param {boolean} options.includeGroup - 是否包含群消息 (默认 true)
     * @param {boolean} options.includeFromMe - 是否包含自己发送的消息 (默认 false)
     * @param {boolean} options.onlyUnread - 是否仅监听未读消息 (默认 true)
     * @returns {Function} 取消监听函数
     *
     * @example
     * const unlisten = WAHelper.onMessage((msg) => {
     *   console.log('新消息:', msg);
     * });
     * // 取消监听：unlisten()
     */
    onMessage: (callback, options = {}) => {
      const { includeGroup = true, includeFromMe = false, onlyUnread = true } = options;

      const handler = (module, originalFunction, msg) => {
        const result = originalFunction.apply(module, [msg]);

        if (msg && (msg.isNewMsg || msg.isNew)) {
          // 过滤条件
          if (!includeGroup && msg.chat?.isGroup) return result;
          if (!includeFromMe && msg.fromMe) return result;
          if (onlyUnread && !(msg.type === 'chat' || msg.type === 'audio' || msg.type === 'image' || msg.type === 'video')) return result;

          callback(serializeMessage(msg));
        }
        return result;
      };

      const injected = window.__FerdiumWhatsApp?.WWebJS?.injectToFunction?.(
        { module: 'WAWebMsgCollection', function: 'add' },
        handler
      );

      return () => {};
    },

    /**
     * 监听消息确认状态变化
     * @param {Function} callback - 回调函数，接收 { messageId, ack }
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onMessageAck(({ messageId, ack }) => {
     *   console.log('消息确认状态变化:', messageId, ack);
     *   // ack: -1=错误，0=待发送，1=已发送服务器，2=已送达，3=已读，4=已播放
     * });
     */
    onMessageAck: (callback) => {
      const handler = (module, originalFunction, msg, ack) => {
        const result = originalFunction.apply(module, [msg, ack]);
        if (msg && msg.id) {
          callback({
            messageId: msg.id._serialized,
            ack,
            ackName: ack === -1 ? 'ERROR' : ack === 0 ? 'PENDING' : ack === 1 ? 'SERVER' : ack === 2 ? 'DEVICE' : ack === 3 ? 'READ' : ack === 4 ? 'PLAYED' : 'UNKNOWN'
          });
        }
        return result;
      };

      const injected = window.__FerdiumWhatsApp?.WWebJS?.injectToFunction?.(
        { module: 'WAWebMsg', function: 'setAck' },
        handler
      );

      return () => {};
    },

    /**
     * 监听消息编辑
     * @param {Function} callback - 回调函数，接收 { messageId, newContent, timestamp }
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onMessageEdit(({ messageId, newContent }) => {
     *   console.log('消息被编辑:', messageId, newContent);
     * });
     */
    onMessageEdit: (callback) => {
      const handler = (module, originalFunction, msg, content, options) => {
        const result = originalFunction.apply(module, [msg, content, options]);
        if (msg && msg.id) {
          callback({
            messageId: msg.id._serialized,
            chatId: msg.chat?.id?._serialized,
            newContent: content,
            timestamp: Date.now(),
          });
        }
        return result;
      };

      const injected = window.__FerdiumWhatsApp?.WWebJS?.injectToFunction?.(
        { module: 'WAWebSendMessageEditAction', function: 'sendMessageEdit' },
        handler
      );

      return () => {};
    },

    /**
     * 监听消息删除
     * @param {Function} callback - 回调函数，接收 { messageId, chatId, deletedAt }
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onMessageDelete(({ messageId, chatId }) => {
     *   console.log('消息被删除:', messageId, chatId);
     * });
     */
    onMessageDelete: (callback) => {
      const handler = (module, originalFunction, chat, messages, onlyLocal) => {
        const result = originalFunction.apply(module, [chat, messages, onlyLocal]);
        if (messages && Array.isArray(messages)) {
          messages.forEach(msg => {
            if (msg && msg.id) {
              callback({
                messageId: msg.id._serialized,
                chatId: chat?.id?._serialized,
                onlyLocal: onlyLocal || false,
                deletedAt: Date.now(),
              });
            }
          });
        }
        return result;
      };

      const injected = window.__FerdiumWhatsApp?.WWebJS?.injectToFunction?.(
        { module: 'WAWebChatDeleteMessageAction', function: 'deleteMessages' },
        handler
      );

      return () => {};
    },

    /**
     * 监听消息反应
     * @param {Function} callback - 回调函数，接收 { messageId, reaction, senderId }
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onReaction(({ messageId, reaction, senderId }) => {
     *   console.log('消息收到反应:', messageId, reaction, senderId);
     * });
     */
    onReaction: (callback) => {
      const handler = (module, originalFunction, msg, reaction, type) => {
        const result = originalFunction.apply(module, [msg, reaction, type]);
        if (msg && msg.id) {
          callback({
            messageId: msg.id._serialized,
            reaction,
            type: type || 'add',
            timestamp: Date.now(),
          });
        }
        return result;
      };

      const injected = window.__FerdiumWhatsApp?.WWebJS?.injectToFunction?.(
        { module: 'WAWebMsgReactionCollection', function: 'add' },
        handler
      );

      return () => {};
    },

    /**
     * 监听聊天已读/已看状态
     * @param {Function} callback - 回调函数，接收 { chatId, isSeen, timestamp }
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onChatRead(({ chatId, isSeen }) => {
     *   console.log('聊天状态变化:', chatId, isSeen ? '已读' : '未读');
     * });
     */
    onChatRead: (callback) => {
      const handler = (module, originalFunction, chat, options) => {
        const result = originalFunction.apply(module, [chat, options]);
        if (chat && chat.id) {
          callback({
            chatId: chat.id._serialized,
            isSeen: true,
            timestamp: Date.now(),
          });
        }
        return result;
      };

      const injected = window.__FerdiumWhatsApp?.WWebJS?.injectToFunction?.(
        { module: 'WAWebUpdateUnreadChatAction', function: 'sendSeen' },
        handler
      );

      return () => {};
    },

    /**
     * 监听群更新事件
     * @param {Function} callback - 回调函数，接收群更新信息
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onGroupUpdate(({ groupId, type, author, timestamp }) => {
     *   console.log('群更新:', groupId, type, author);
     *   // type: 'add' | 'remove' | 'promote' | 'demote' | 'subject' | 'description' | 'picture'
     * });
     */
    onGroupUpdate: (callback) => {
      const listeners = [];

      try {
        const Socket = getModule('WAWebSocketModel')?.Socket;
        if (!Socket) return () => {};

        const groupUpdateHandler = (_, notification) => {
          if (notification && notification.type) {
            callback({
              groupId: notification.chatId?._serialized || notification.chatId,
              type: notification.type,
              author: notification.author?._serialized || notification.author,
              timestamp: notification.timestamp ? notification.timestamp * 1000 : Date.now(),
              raw: notification,
            });
          }
        };

        Socket.on('change:group_update', groupUpdateHandler);
        listeners.push(() => Socket.off('change:group_update', groupUpdateHandler));
      } catch (error) {
        console.error('[WAHelper] onGroupUpdate 错误:', error);
      }

      return () => {
        listeners.forEach(fn => fn());
      };
    },

    /**
     * 监听群成员变更
     * @param {Function} callback - 回调函数，接收 { groupId, type, participants, author }
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onGroupParticipant(({ groupId, type, participants }) => {
     *   console.log('群成员变更:', groupId, type, participants);
     *   // type: 'add' | 'remove' | 'promote' | 'demote'
     * });
     */
    onGroupParticipant: (callback) => {
      const handler = (module, originalFunction, chat, participants) => {
        const result = originalFunction.apply(module, [chat, participants]);

        // 尝试从调用栈推断操作类型
        const caller = new Error().stack;
        const type = caller?.includes('promote') ? 'promote'
          : caller?.includes('demote') ? 'demote'
          : caller?.includes('add') ? 'add'
          : caller?.includes('remove') ? 'remove'
          : 'unknown';

        if (chat && chat.id && participants) {
          callback({
            groupId: chat.id._serialized,
            type,
            participants: participants.map(p => p.id?._serialized || p.id),
            timestamp: Date.now(),
          });
        }
        return result;
      };

      // 监听多个可能的操作
      const modules = [
        { module: 'WAWebGroupParticipantsAction', function: 'addGroupParticipants' },
        { module: 'WAWebGroupParticipantsAction', function: 'removeGroupParticipants' },
        { module: 'WAWebGroupParticipantsAction', function: 'promoteGroupParticipant' },
        { module: 'WAWebGroupParticipantsAction', function: 'demoteGroupParticipant' },
      ];

      modules.forEach(({ module, function: func }) => {
        window.__FerdiumWhatsApp?.WWebJS?.injectToFunction?.(
          { module, function: func },
          handler
        );
      });

      return () => {};
    },

    /**
     * 监听连接状态变化
     * @param {Function} callback - 回调函数，接收 { state, prevState, timestamp }
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onConnectionChange(({ state }) => {
     *   console.log('连接状态变化:', state);
     *   // state: 'CONNECTED' | 'DISCONNECTED' | 'UNPAIRED' | 'OPENING' | 'PAIRING' | 'TIMEOUT'
     * });
     */
    onConnectionChange: (callback) => {
      const listeners = [];

      try {
        const Socket = getModule('WAWebSocketModel')?.Socket;
        if (!Socket) return () => {};

        let prevState = Socket.state;

        const stateHandler = (_, newState) => {
          callback({
            state: newState,
            prevState,
            timestamp: Date.now(),
            stateName: {
              'CONNECTED': '已连接',
              'DISCONNECTED': '已断开',
              'UNPAIRED': '未配对',
              'UNPAIRED_IDLE': '配对超时',
              'OPENING': '打开中',
              'PAIRING': '配对中',
              'TIMEOUT': '超时',
            }[newState] || newState
          });
          prevState = newState;
        };

        Socket.on('change:state', stateHandler);
        listeners.push(() => Socket.off('change:state', stateHandler));
      } catch (error) {
        console.error('[WAHelper] onConnectionChange 错误:', error);
      }

      return () => {
        listeners.forEach(fn => fn());
      };
    },

    /**
     * 监听电池状态变化
     * @param {Function} callback - 回调函数，接收 { level, plugged, timestamp }
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onBatteryChange(({ level, plugged }) => {
     *   console.log('电池状态:', level + '%', plugged ? '充电中' : '未充电');
     * });
     */
    onBatteryChange: (callback) => {
      const listeners = [];

      try {
        const Socket = getModule('WAWebSocketModel')?.Socket;
        if (!Socket) return () => {};

        const batteryHandler = (_, batteryInfo) => {
          callback({
            level: batteryInfo?.level || batteryInfo?.battery || 0,
            plugged: batteryInfo?.plugged || batteryInfo?.isCharging || false,
            timestamp: Date.now(),
          });
        };

        Socket.on('change:battery', batteryHandler);
        listeners.push(() => Socket.off('change:battery', batteryHandler));
      } catch (error) {
        console.error('[WAHelper] onBatteryChange 错误:', error);
      }

      return () => {
        listeners.forEach(fn => fn());
      };
    },

    /**
     * 监听来电
     * @param {Function} callback - 回调函数，接收来电信息
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onCall(({ callId, from, isVideo, timestamp }) => {
     *   console.log('收到来电:', callId, from, isVideo ? '视频' : '音频');
     * });
     */
    onCall: (callback) => {
      const listeners = [];

      try {
        const Socket = getModule('WAWebSocketModel')?.Socket;
        if (!Socket) return () => {};

        const callHandler = (_, callInfo) => {
          if (callInfo) {
            callback({
              callId: callInfo.id || callInfo.callId,
              from: callInfo.from?._serialized || callInfo.from,
              isVideo: callInfo.isVideo || callInfo.isVideoCall || false,
              isGroup: callInfo.isGroup || false,
              timestamp: callInfo.timestamp ? callInfo.timestamp * 1000 : Date.now(),
              raw: callInfo,
            });
          }
        };

        Socket.on('call', callHandler);
        listeners.push(() => Socket.off('call', callHandler));
      } catch (error) {
        console.error('[WAHelper] onCall 错误:', error);
      }

      return () => {
        listeners.forEach(fn => fn());
      };
    },

    /**
     * 监听 QR 码
     * @param {Function} callback - 回调函数，接收 QR 码数据
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onQR((qr) => {
     *   console.log('QR 码:', qr);
     *   // 可以使用二维码库生成显示
     * });
     */
    onQR: (callback) => {
      const listeners = [];

      try {
        const Socket = getModule('WAWebSocketModel')?.Socket;
        if (!Socket) return () => {};

        const qrHandler = (_, qrData) => {
          if (qrData) {
            callback(qrData);
          }
        };

        Socket.on('qr', qrHandler);
        listeners.push(() => Socket.off('qr', qrHandler));
      } catch (error) {
        console.error('[WAHelper] onQR 错误:', error);
      }

      return () => {
        listeners.forEach(fn => fn());
      };
    },

    /**
     * 监听认证状态
     * @param {Function} callback - 回调函数，接收认证状态
     * @returns {Function} 取消监听函数
     *
     * @example
     * WAHelper.onAuthChange(({ state, message }) => {
     *   console.log('认证状态:', state, message);
     *   // state: 'authenticated' | 'auth_failure' | 'logout'
     * });
     */
    onAuthChange: (callback) => {
      const listeners = [];

      try {
        const Socket = getModule('WAWebSocketModel')?.Socket;
        if (!Socket) return () => {};

        const authHandler = (_, authInfo) => {
          callback(authInfo || {});
        };

        Socket.on('authenticated', authHandler);
        listeners.push(() => Socket.off('authenticated', authHandler));

        const failureHandler = (msg) => {
          callback({ state: 'auth_failure', message: msg });
        };

        Socket.on('auth_failure', failureHandler);
        listeners.push(() => Socket.off('auth_failure', failureHandler));
      } catch (error) {
        console.error('[WAHelper] onAuthChange 错误:', error);
      }

      return () => {
        listeners.forEach(fn => fn());
      };
    },

    /**
     * 全局事件监听器管理
     * @returns {Object} 事件管理器 API
     *
     * @example
     * const events = WAHelper.eventManager();
     * events.on('message', (msg) => console.log(msg));
     * events.on('ack', ({ messageId, ack }) => console.log(ack));
     * events.removeAllListeners();
     */
    eventManager: () => {
      const eventListeners = new Map();

      const on = (event, callback) => {
        if (!eventListeners.has(event)) {
          eventListeners.set(event, []);
        }
        eventListeners.get(event).push(callback);
        return () => off(event, callback);
      };

      const off = (event, callback) => {
        if (eventListeners.has(event)) {
          const listeners = eventListeners.get(event);
          const index = listeners.indexOf(callback);
          if (index > -1) {
            listeners.splice(index, 1);
          }
        }
      };

      const emit = (event, data) => {
        if (eventListeners.has(event)) {
          eventListeners.get(event).forEach(cb => {
            try {
              cb(data);
            } catch (err) {
              console.error('[WAHelper] Event listener error:', err);
            }
          });
        }
      };

      const removeAllListeners = (event) => {
        if (event) {
          eventListeners.delete(event);
        } else {
          eventListeners.clear();
        }
      };

      const getListenerCount = (event) => {
        return eventListeners.get(event)?.length || 0;
      };

      return { on, off, emit, removeAllListeners, getListenerCount };
    },

    // ==================== 调试帮助 ====================

    debug: () => {
      console.log('===== WAHelper 调试信息 =====');
      console.log('版本:', window.WAHelper.version);
      console.log('require 可用:', !!window.require);
      console.log('当前用户:', WAHelper.getMe());
      console.log('连接状态:', WAHelper.getConnectionState());
      console.log('WWeb 版本:', WAHelper.getWWebVersion());
      console.log('聊天数量:', WAHelper.getChatList().length);
      console.log('未读聊天:', WAHelper.getUnreadChats().length);
      console.log('联系人数量:', WAHelper.getAllContacts().length);
      console.log('===========================');
    },

    help: () => {
      console.log(`
╔══════════════════════════════════════════════════════════╗
║         WAHelper - WhatsApp Web 控制台工具 v2.0          ║
╠══════════════════════════════════════════════════════════╣
║ [聊天管理]                                               ║
║   .getChatList()            - 获取所有聊天                ║
║   .getChat(id)              - 获取聊天详情                ║
║   .getChatMessages(id, n)   - 获取聊天消息（别名）        ║
║   .searchChat(query)        - 搜索聊天                    ║
║   .getUnreadChats()         - 获取未读聊天                ║
║   .getPinnedChats()         - 获取置顶聊天                ║
║   .getArchivedChats()       - 获取归档聊天                ║
║   .sendSeen(id)             - 标记为已读                  ║
║   .markChatUnread(id)       - 标记为未读                  ║
║   .archiveChat(id)          - 归档聊天                    ║
║   .unarchiveChat(id)        - 取消归档                    ║
║   .pinChat(id)              - 置顶聊天                    ║
║   .unpinChat(id)            - 取消置顶                    ║
║   .muteChat(id, date)       - 静音聊天                    ║
║   .unmuteChat(id)           - 取消静音                    ║
║   .deleteChat(id)           - 删除聊天                    ║
║   .clearChat(id)            - 清空聊天                    ║
║                                                          ║
║ [群聊管理]                                               ║
║   .getGroupMetadata(id)     - 获取群元数据                ║
║   .getGroupData(id)         - 获取群组数据（别名）        ║
║   .getGroupMembers(id)      - 获取群成员                  ║
║   .getGroupAdmins(id)       - 获取群管理员                ║
║   .setGroupSubject(id, s)   - 设置群主题                  ║
║   .setGroupDescription(id,d)- 设置群描述                  ║
║   .addGroupParticipants(g,p)- 添加成员                    ║
║   .removeGroupParticipants  - 移除成员                    ║
║   .promoteGroupParticipant  - 提升管理员                  ║
║   .demoteGroupParticipant   - 降级管理员                  ║
║   .leaveGroup(id)           - 退出群聊                    ║
║                                                          ║
║ [消息操作]                                               ║
║   .getMessages(id, n)       - 获取消息列表                ║
║   .getRecentMessages(id)    - 获取最近消息（别名）        ║
║   .getMessage(id)           - 获取单条消息                ║
║   .sendMessage(id, text)    - 发送消息                    ║
║   .replyMessage(id, text)   - 回复消息                    ║
║   .sendReply(id, text, msgId)- 回复消息（别名）          ║
║   .markAsRead(id)           - 标记已读                    ║
║   .forwardMessage(id, msgId)- 转发消息                    ║
║   .editMessage(id, text)    - 编辑消息                    ║
║   .deleteMessage(id, msgId) - 删除消息                    ║
║   .unpinMessage(id)         - 取消置顶消息                ║
║   .sendReaction(id, emoji)  - 发送反应                    ║
║   .getQuotedMessage(id)     - 获取引用消息                ║
║   .downloadMedia(id)        - 下载媒体                    ║
║                                                          ║
║ [联系人管理]                                             ║
║   .getContact(id)           - 获取联系人详情              ║
║   .getProfilePicUrl(id)     - 获取头像 URL                 ║
║   .getContactStatus(id)     - 获取状态                    ║
║   .getAllContacts()         - 获取所有联系人              ║
║   .getMyContacts()          - 获取我的联系人              ║
║   .blockContact(id)         - 屏蔽联系人                  ║
║   .unblockContact(id)       - 取消屏蔽                    ║
║                                                          ║
║ [状态/在线]                                              ║
║   .sendPresenceAvailable()  - 设置在线                    ║
║   .sendPresenceUnavailable()- 设置离线                    ║
║   .sendStateTyping(id)      - 正在输入                    ║
║   .sendStateRecording(id)   - 正在录音                    ║
║   .clearState(id)           - 清除状态                    ║
║   .setStatus(text)          - 设置状态                    ║
║                                                          ║
║ [工具方法]                                               ║
║   .getConnectionState()     - 获取连接状态                ║
║   .getMe()                  - 获取当前账号                ║
║   .getWid()                 - 获取 Wid 用户信息            ║
║   .getWWebVersion()         - 获取 WWeb 版本               ║
║   .getStatus()              - 获取自己的状态              ║
║   .getAbout(id)             - 获取联系人关于信息          ║
║   .generateId(n)            - 生成随机 ID                 ║
║   .arrayBufferToBase64(buf) - ArrayBuffer 转 Base64       ║
║   .compareWwebVersions()    - 版本比较                    ║
║                                                          ║
║ [事件监听]                                               ║
║   .onMessage(cb)            - 监听新消息                  ║
║   .onMessageAck(cb)         - 监听消息确认                ║
║   .onMessageEdit(cb)        - 监听消息编辑                ║
║   .onMessageDelete(cb)      - 监听消息删除                ║
║   .onReaction(cb)           - 监听消息反应                ║
║   .onChatRead(cb)           - 监听聊天已读                ║
║   .onGroupUpdate(cb)        - 监听群更新                  ║
║   .onGroupParticipant(cb)   - 监听群成员变更              ║
║   .onConnectionChange(cb)   - 监听连接状态                ║
║   .onBatteryChange(cb)      - 监听电池状态                ║
║   .onCall(cb)               - 监听来电                    ║
║   .onQR(cb)                 - 监听 QR 码                   ║
║   .onAuthChange(cb)         - 监听认证状态                ║
║   .eventManager()           - 事件管理器                  ║
║                                                          ║
║ [调试帮助]                                               ║
║   .debug()                  - 打印调试信息                ║
║   .help()                   - 显示帮助信息                ║
╚══════════════════════════════════════════════════════════╝
`);
    },

    // ==================== DevTools 特有方法 ====================

    /**
     * 获取所有可用的 WhatsApp 内部模块
     * @returns {Object} 模块集合
     */
    getModules: () => {
      try {
        const Socket = window.require('WAWebSocketModel')?.Socket;
        const Conn = window.require('WAWebConnModel')?.Conn;
        const Chat = window.require('WAWebCollections')?.Chat;
        const Contact = window.require('WAWebCollections')?.Contact;
        const Msg = window.require('WAWebCollections')?.Msg;
        const GroupMetadata = window.require('WAWebCollections')?.GroupMetadata;
        const Reactions = window.require('WAWebCollections')?.Reactions;
        const WidFactory = window.require('WAWebWidFactory');
        const UserPrefsMeUser = window.require('WAWebUserPrefsMeUser');

        return {
          // 核心模块
          Socket: Socket ? { state: Socket.state, isOpen: Socket.isOpen } : null,
          Conn: Conn ? { wid: Conn.wid?.user, pushname: Conn.pushname } : null,
          // 集合
          Chat: Chat ? { count: Chat.length || Chat.getModelsArray?.()?.length || 0 } : null,
          Contact: Contact ? { count: Contact.length || Contact.getModelsArray?.()?.length || 0 } : null,
          Msg: Msg ? { available: true } : null,
          GroupMetadata: GroupMetadata ? { available: true } : null,
          Reactions: Reactions ? { available: true } : null,
          // 工具类
          WidFactory: WidFactory ? { createWid: typeof WidFactory.createWid === 'function' } : null,
          UserPrefsMeUser: UserPrefsMeUser ? { available: true } : null,
        };
      } catch (e) {
        console.error('[WAHelper] 无法获取模块:', e.message);
        return { error: e.message };
      }
    },

    /**
     * 获取当前连接详细信息
     * @returns {Object} 连接状态信息
     */
    getConnectionInfo: () => {
      try {
        const Conn = window.require('WAWebConnModel').Conn;
        const Socket = window.require('WAWebSocketModel').Socket;
        return {
          state: Socket.state,
          isConnected: Socket.isOpen,
          wid: Conn.wid,
          pushname: Conn.pushname,
          platform: Conn.platform,
          locale: Conn.locale,
          battery: Conn.battery,
          plugged: Conn.plugged,
        };
      } catch (e) {
        console.error('[WAHelper] 获取连接信息失败:', e.message);
        return {};
      }
    },

    /**
     * 获取被阻止的联系人列表
     * @returns {Array} 被阻止的联系人数组
     */
    getBlockedContacts: () => {
      try {
        return window.require('WAWebBlocklistCollection').BlocklistCollection.getModelsArray();
      } catch (e) {
        console.error('[WAHelper] 获取阻止列表失败:', e.message);
        return [];
      }
    },

    /**
     * 获取完整联系人列表 (使用 getModelsArray)
     * @returns {Array} 联系人数组
     */
    getContacts: () => {
      try {
        const ContactCollection = window.require('WAWebCollections').Contact;
        const models = ContactCollection.getModelsArray ? ContactCollection.getModelsArray() : [];

        if (!Array.isArray(models)) {
          console.error('[WAHelper] Contact.getModelsArray() 返回的不是数组');
          return [];
        }

        return models.map(contact => {
          try {
            return {
              id: contact.id?._serialized || contact.id?.user,
              number: contact.userid || contact.phoneNumber,
              name: contact.name || contact.pushName,
              pushname: contact.pushname || contact.pushName,
              isMe: contact.isMe,
              isUser: contact.isUser,
              isGroup: contact.isGroup,
              isWAContact: contact.isWAContact,
              isBusiness: contact.isBusiness,
              verifiedName: contact.verifiedName,
            };
          } catch (e) {
            return null;
          }
        }).filter(c => c !== null);
      } catch (e) {
        console.error('[WAHelper] 获取联系人失败:', e.message);
        return [];
      }
    },

    /**
     * 通过号码获取 ID
     * @param {string} number 电话号码
     * @returns {Promise<string|null>} 用户 ID
     */
    getNumberId: async (number) => {
      try {
        const result = await window.require('WAWebQueryNumberIdJob').queryNumberId(number);
        return result?.wid?._serialized;
      } catch (e) {
        console.error('[WAHelper] 获取号码 ID 失败:', e.message);
        return null;
      }
    },

    /**
     * 获取格式化号码
     * @param {string} number 电话号码
     * @returns {Promise<string>} 格式化后的号码
     */
    getFormattedNumber: async (number) => {
      try {
        const result = await window.require('WAWebQueryNumberIdJob').queryNumberId(number);
        return result?.formattedNumber || number;
      } catch (e) {
        console.error('[WAHelper] 格式化号码失败:', e.message);
        return number;
      }
    },

    /**
     * 获取共同群组
     * @param {string} contactId 联系人 ID
     * @returns {Promise<Array>} 共同群组数组
     */
    getCommonGroups: async (contactId) => {
      try {
        const wid = window.require('WAWebWidFactory').createWid(contactId);
        return await window.require('WAWebContactProfilePicQueryJob').getCommonGroups(wid);
      } catch (e) {
        console.error('[WAHelper] 获取共同群组失败:', e.message);
        return [];
      }
    },

    // ==================== 兼容性别名 ====================

    /**
     * 获取聊天消息（兼容别名）
     * @param {string} chatId 聊天 ID
     * @param {number} count 消息数量
     * @returns {Promise<Array>} 消息数组
     */
    getChatMessages: (chatId, count = 20) => WAHelper.getMessages(chatId, count),

    /**
     * 获取群组数据（兼容别名）
     * @param {string} groupId 群组 ID
     * @returns {Promise<Object|null>} 群组数据
     */
    getGroupData: (groupId) => WAHelper.getGroupMetadata(groupId),

    /**
     * 发送回复消息（兼容别名）
     * @param {string} chatId 聊天 ID
     * @param {string} text 回复内容
     * @param {string} msgId 引用消息 ID
     * @returns {Promise<Object>} 消息结果
     */
    sendReply: (chatId, text, msgId) => WAHelper.replyMessage(msgId, text, { chatId }),

    /**
     * 获取最近消息（兼容别名）
     * @param {string} chatId 聊天 ID
     * @returns {Promise<Array>} 最近消息数组
     */
    getRecentMessages: (chatId) => WAHelper.getMessages(chatId, 20),

    /**
     * 获取自己的状态信息
     * @returns {string|null} 状态文本
     */
    getStatus: () => {
      try {
        const Conn = window.require('WAWebConnModel').Conn;
        return Conn?.status || null;
      } catch (e) {
        console.error('[WAHelper] 获取状态失败:', e.message);
        return null;
      }
    },

    /**
     * 获取联系人的 "关于" 信息
     * @param {string} contactId 联系人 ID
     * @returns {string|null} 关于信息
     */
    getAbout: (contactId) => {
      try {
        const WidFactory = window.require('WAWebWidFactory');
        const ContactCollection = window.require('WAWebCollections').Contact;
        const wid = WidFactory.createWid(contactId);
        const contact = ContactCollection.get(wid);
        return contact?.status || null;
      } catch (e) {
        console.error('[WAHelper] 获取关于信息失败:', e.message);
        return null;
      }
    },
  };

  console.log('[WAHelper] 加载完成！输入 WAHelper.help() 查看可用方法');
  console.log('[WAHelper] 提示：可使用 WAHelper.debug() 查看当前状态');

})();
