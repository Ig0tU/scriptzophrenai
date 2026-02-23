// ==UserScript==
// @name         Multi AI Sync Chat
// @namespace    https://github.com/jiangjianbo/multi-ai-chat-userscript
// @version      0.2
// @description  Sync and compare multiple AI chat conversations. Supports Local AI providers.
// @author       jiangjianbo
// @match        *://www.kimi.com/chat/*
// @match        *://gemini.google.com/*
// @match        *://chatgpt.com/*
// @match        *://chat.deepseek.com/*
// @match        *://x.com/i/grok*
// @match        *://www.tongyi.com/*
// @match        *://*/*multi-ai-sync-chat-window*
// @match        http://localhost:*/*
// @match        http://127.0.0.1:*/*
// @match        http://0.0.0.0:*/*
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_registerMenuCommand
// @grant        GM_openInTab
// ==/UserScript==

(function() {
    'use strict';

    /**
     * Constants
     */
    const CONSTANTS = {
        REGISTRY_KEY: 'ai_chat_registry',
        BROADCAST_KEY: 'ai_chat_broadcast',
        SETTINGS_KEY: 'ai_chat_settings',
        RESPONSE_PREFIX: 'ai_chat_response_',
        HEARTBEAT_INTERVAL: 10000,
        CLEANUP_THRESHOLD: 30000 // 30 seconds
    };

    /**
     * Multi-language Support
     */
    const LANGS = {
        en: {
            syncCompare: "Sync Compare",
            multipleAiChat: "Multiple AI Sync Chat",
            layout: "Layout",
            settings: "Settings",
            newChat: "New Chat",
            confirmSwitch: "Are you sure you want to switch AI? Current content will be replaced.",
            close: "Close",
            share: "Share",
            openInWindow: "Open in Window",
            webSearch: "Web Search",
            send: "Send",
            addProvider: "Add Provider",
            providerName: "Name",
            providerUrl: "URL Prefix",
            actions: "Actions",
            remove: "Remove",
            save: "Save",
            cancel: "Cancel",
            manageProviders: "Manage AI Providers"
        },
        zh: {
            syncCompare: "同步对比",
            multipleAiChat: "多个AI同步聊天",
            layout: "布局",
            settings: "设置",
            newChat: "新对话",
            confirmSwitch: "确定要切换AI吗？当前内容将被替换。",
            close: "关闭",
            share: "分享",
            openInWindow: "在窗口中打开",
            webSearch: "网页搜索",
            send: "发送",
            addProvider: "添加提供商",
            providerName: "名称",
            providerUrl: "URL 前缀",
            actions: "操作",
            remove: "删除",
            save: "保存",
            cancel: "取消",
            manageProviders: "管理 AI 提供商"
        }
    };

    /**
     * Default AI Providers
     */
    const DEFAULT_AI_PROVIDERS = [
        { name: "Kimi", url: "https://www.kimi.com/chat/" },
        { name: "Gemini", url: "https://gemini.google.com/" },
        { name: "ChatGPT", url: "https://chatgpt.com/" },
        { name: "DeepSeek", url: "https://chat.deepseek.com/" },
        { name: "Grok", url: "https://x.com/i/grok" },
        { name: "Tongyi", url: "https://www.tongyi.com/" }
    ];

    /**
     * Utilities
     */
    class Utils {
        static getBrowserLang() {
            const lang = navigator.language || navigator.userLanguage;
            const langCode = lang.split('-')[0];
            return LANGS[langCode] ? langCode : 'en';
        }

        static getLangText(key) {
            const lang = Utils.getBrowserLang();
            return (LANGS[lang] && LANGS[lang][key]) || LANGS['en'][key];
        }

        static generateId(prefix = 'id') {
            return `${prefix}-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
        }

        static createElement(tag, attrs, children) {
            const elem = document.createElement(tag);
            if (attrs) {
                for (const key in attrs) {
                    if (key === 'style' && typeof attrs[key] === 'object') {
                        Object.assign(elem.style, attrs[key]);
                    } else if (key.startsWith('on') && typeof attrs[key] === 'function') {
                        elem.addEventListener(key.substring(2).toLowerCase(), attrs[key]);
                    } else {
                        elem.setAttribute(key, attrs[key]);
                    }
                }
            }
            if (children) {
                children.forEach(child => {
                    if (typeof child === 'string') {
                        elem.appendChild(document.createTextNode(child));
                    } else if (child instanceof Node) {
                        elem.appendChild(child);
                    }
                });
            }
            return elem;
        }

        static $(selector, context = document) {
            return context.querySelector(selector);
        }

        static $$(selector, context = document) {
            return context.querySelectorAll(selector);
        }

        static isRTL() {
            return Utils.getBrowserLang() === 'ar';
        }

        static debounce(func, wait) {
            let timeout;
            return function (...args) {
                clearTimeout(timeout);
                timeout = setTimeout(() => func.apply(this, args), wait);
            };
        }
    }

    /**
     * Settings Manager (GM Storage)
     */
    class SettingsManager {
        static getSettings() {
            const defaultSettings = {
                providers: DEFAULT_AI_PROVIDERS,
                layout: 2
            };
            try {
                const stored = GM_getValue(CONSTANTS.SETTINGS_KEY);
                if (stored) {
                    const parsed = JSON.parse(stored);
                    return { ...defaultSettings, ...parsed, providers: parsed.providers || defaultSettings.providers };
                }
            } catch (e) {
                console.error("Failed to load settings", e);
            }
            return defaultSettings;
        }

        static saveSettings(settings) {
            GM_setValue(CONSTANTS.SETTINGS_KEY, JSON.stringify(settings));
        }

        static addProvider(provider) {
            const settings = SettingsManager.getSettings();
            settings.providers.push(provider);
            SettingsManager.saveSettings(settings);
        }

        static removeProvider(index) {
            const settings = SettingsManager.getSettings();
            if (index >= 0 && index < settings.providers.length) {
                settings.providers.splice(index, 1);
                SettingsManager.saveSettings(settings);
            }
        }

        static updateProvider(index, provider) {
            const settings = SettingsManager.getSettings();
             if (index >= 0 && index < settings.providers.length) {
                settings.providers[index] = provider;
                SettingsManager.saveSettings(settings);
            }
        }
    }

    /**
     * Communication Manager (Cross-Origin Sync)
     */
    class CommunicationManager {
        constructor(tabId) {
            this.tabId = tabId;
            this.listeners = {};
            this.registryListenerId = null;
            this.broadcastListenerId = null;
            this.responseListeners = {};
        }

        // --- Provider Methods ---

        register(info) {
            this.updateRegistry(info);
            // Heartbeat
            setInterval(() => this.updateRegistry(info), CONSTANTS.HEARTBEAT_INTERVAL);

            // Listen for Broadcasts
            this.broadcastListenerId = GM_addValueChangeListener(CONSTANTS.BROADCAST_KEY, (name, oldVal, newVal, remote) => {
                if (remote && newVal) {
                    try {
                        const msg = JSON.parse(newVal);
                        // Filter by targetTabId if present
                        if (!msg.targetTabId || msg.targetTabId === this.tabId) {
                            this.trigger('broadcast', msg);
                        }
                    } catch (e) { console.error("Broadcast parse error", e); }
                }
            });
        }

        updateRegistry(info) {
            const registry = this.getRegistry();
            registry[this.tabId] = { ...info, lastSeen: Date.now() };
            GM_setValue(CONSTANTS.REGISTRY_KEY, JSON.stringify(registry));
        }

        sendResponse(msg) {
            const key = CONSTANTS.RESPONSE_PREFIX + this.tabId;
            GM_setValue(key, JSON.stringify({
                ...msg,
                timestamp: Date.now(),
                nonce: Math.random()
            }));
        }

        // --- Main Window Methods ---

        startMainWindow() {
            // Watch Registry for new providers
            this.registryListenerId = GM_addValueChangeListener(CONSTANTS.REGISTRY_KEY, (name, oldVal, newVal, remote) => {
                this.syncRegistryListeners();
            });
            this.syncRegistryListeners();

            // Clean up old entries periodically
            setInterval(() => this.cleanupRegistry(), CONSTANTS.CLEANUP_THRESHOLD);
        }

        syncRegistryListeners() {
            const registry = this.getRegistry();
            const activeTabIds = Object.keys(registry);
            
            // Add new listeners
            activeTabIds.forEach(tid => {
                if (!this.responseListeners[tid]) {
                    const key = CONSTANTS.RESPONSE_PREFIX + tid;
                    const listenerId = GM_addValueChangeListener(key, (name, oldVal, newVal, remote) => {
                        if (remote && newVal) {
                            try {
                                const msg = JSON.parse(newVal);
                                this.trigger('response', { tabId: tid, ...msg });
                            } catch (e) { console.error("Response parse error", e); }
                        }
                    });
                    this.responseListeners[tid] = listenerId;
                    this.trigger('provider_joined', { tabId: tid, info: registry[tid] });
                }
            });
        }

        cleanupRegistry() {
            const registry = this.getRegistry();
            const now = Date.now();
            let changed = false;

            Object.keys(registry).forEach(tid => {
                if (now - registry[tid].lastSeen > CONSTANTS.CLEANUP_THRESHOLD * 2) {
                    delete registry[tid];
                    changed = true;
                    // Also remove listener logic if we could, but without removeValueChangeListener support check, we skip
                    delete this.responseListeners[tid];
                    this.trigger('provider_left', { tabId: tid });
                }
            });

            if (changed) {
                GM_setValue(CONSTANTS.REGISTRY_KEY, JSON.stringify(registry));
            }
        }

        sendBroadcast(msg) {
            GM_setValue(CONSTANTS.BROADCAST_KEY, JSON.stringify({
                ...msg,
                timestamp: Date.now(),
                nonce: Math.random()
            }));
        }

        getRegistry() {
            try {
                return JSON.parse(GM_getValue(CONSTANTS.REGISTRY_KEY, '{}'));
            } catch (e) { return {}; }
        }

        // --- Event Bus ---

        on(event, callback) {
            if (!this.listeners[event]) this.listeners[event] = [];
            this.listeners[event].push(callback);
        }

        trigger(event, data) {
            if (this.listeners[event]) {
                this.listeners[event].forEach(cb => cb(data));
            }
        }
    }

    /**
     * Page Drivers
     */
    class GenericPageDriver {
        constructor() {
            this.utils = Utils;
            this.selectors = {
                inputArea: 'textarea, input[type="text"], [contenteditable="true"]',
                sendButton: 'button[type="submit"], button[aria-label="Send"], button[aria-label="发送"]',
                chatHistory: 'main, .chat-history, [role="main"]',
                messageItem: '.message, .chat-message, .group',
                newChatButton: 'a[href="/"], button[aria-label="New chat"]'
            };
        }

        async getUsername() {
            return "User";
        }

        async sendMessage(message) {
            const input = this.utils.$(this.selectors.inputArea);
            if (input) {
                // Handle contenteditable
                if (input.contentEditable === 'true') {
                    input.innerText = message;
                } else {
                    input.value = message;
                }

                input.dispatchEvent(new Event('input', { bubbles: true }));
                input.dispatchEvent(new Event('change', { bubbles: true }));

                // Wait a bit for UI to update
                await new Promise(r => setTimeout(r, 500));

                const sendBtn = this.utils.$(this.selectors.sendButton);
                if (sendBtn && !sendBtn.disabled) {
                    sendBtn.click();
                } else {
                    // Try Enter key
                    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
                }
            }
        }

        async getAnswer() {
            // Generic attempt to get last message
            const history = this.utils.$(this.selectors.chatHistory);
            if (history) {
                 return history.innerHTML;
            }
            return "";
        }

        addFloatingToolbars() {
            // Implement if selectors match
        }
    }

    class KimiPageDriver extends GenericPageDriver {
        constructor() {
            super();
            this.selectors = {
                inputArea: '#prompt-textarea',
                sendButton: '.send-button',
                chatHistory: '.chat-messages-container'
            };
        }
    }

    class GeminiPageDriver extends GenericPageDriver {
        constructor() {
            super();
            this.selectors = {
                inputArea: '.ql-editor, textarea',
                sendButton: '.send-button, button[aria-label="Send message"]'
            };
        }
    }

    class ChatGPTPageDriver extends GenericPageDriver {
        constructor() {
            super();
            this.selectors = {
                inputArea: '#prompt-textarea',
                sendButton: '[data-testid="send-button"]'
            };
        }
    }

    class DeepSeekPageDriver extends GenericPageDriver {
        constructor() {
            super();
            this.selectors = {
                inputArea: 'textarea',
                sendButton: 'div[role="button"]:has(svg)' // Often an icon
            };
        }
    }

    class GrokPageDriver extends GenericPageDriver {
        constructor() {
            super();
             this.selectors = {
                inputArea: 'div[data-testid="tweetTextarea_0"]', // Twitter-like
                sendButton: '[data-testid="tweetButtonInline"]'
            };
        }
    }

    class TongyiPageDriver extends GenericPageDriver {
        constructor() {
            super();
             this.selectors = {
                inputArea: 'textarea.next-input',
                sendButton: 'button.next-btn-primary'
            };
        }
    }

    class LocalPageDriver extends GenericPageDriver {
        constructor() {
            super();
             this.selectors = {
                inputArea: 'textarea',
                sendButton: 'button'
            };
        }
    }

    /**
     * Injection Controller (Runs on Provider Pages)
     */
    class InjectionController {
        constructor() {
            this.tabId = Utils.generateId('tab');
            this.comm = new CommunicationManager(this.tabId);
            this.driver = this.createDriver();
            this.url = window.location.href;
            this.providerName = this.getProviderName();
        }

        createDriver() {
            const url = window.location.href;
            if (url.includes('kimi.com')) return new KimiPageDriver();
            if (url.includes('gemini.google.com')) return new GeminiPageDriver();
            if (url.includes('chatgpt.com')) return new ChatGPTPageDriver();
            if (url.includes('deepseek.com')) return new DeepSeekPageDriver();
            if (url.includes('x.com/i/grok')) return new GrokPageDriver();
            if (url.includes('tongyi.com')) return new TongyiPageDriver();
            if (url.includes('localhost') || url.includes('127.0.0.1')) return new LocalPageDriver();
            return new GenericPageDriver();
        }

        getProviderName() {
            const settings = SettingsManager.getSettings();
            const provider = settings.providers.find(p => this.url.includes(p.url.replace('https://', '')));
            return provider ? provider.name : "Unknown AI";
        }

        init() {
            // Register with Registry
            this.comm.register({
                url: this.url,
                name: this.providerName
            });

            // Listen for broadcasts
            this.comm.on('broadcast', (msg) => this.handleBroadcast(msg));

            // Add Sync Button
            this.addSyncButton();

            // Setup Auto-Response Listener
            this.setupAnswerListener();

            console.log(`[MultiAI] Injected into ${this.providerName} (${this.tabId})`);
        }

        addSyncButton() {
            const btn = Utils.createElement('button', {
                style: {
                    position: 'fixed',
                    top: '10px',
                    right: '10px',
                    zIndex: '99999',
                    padding: '8px 12px',
                    backgroundColor: '#007bff',
                    color: '#fff',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    fontSize: '14px',
                    boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                },
                onclick: () => this.openMainWindow()
            }, [Utils.getLangText('syncCompare')]);
            document.body.appendChild(btn);
        }

        openMainWindow() {
            const w = window.open('', 'multi-ai-sync-chat-window');
            if (w) {
               new MainWindowController(w).init();
            }
        }

        handleBroadcast(msg) {
            if (msg.type === 'chat') {
                this.driver.sendMessage(msg.message);
                this.waitForAnswer(msg.chatId);
            }
        }

        waitForAnswer(chatId) {
            let lastAnswer = "";
            let checkInterval = setInterval(async () => {
                const answer = await this.driver.getAnswer();
                if (answer && answer !== lastAnswer && answer.length > lastAnswer.length) {
                    lastAnswer = answer;
                    this.comm.sendResponse({
                        chatId: chatId,
                        type: 'answer',
                        answer: answer,
                        done: false
                    });
                }
            }, 1000);

            setTimeout(() => clearInterval(checkInterval), 120000);
        }

        setupAnswerListener() {
        }
    }

    /**
     * Main Window Controller (Manages the Sync UI)
     */
    class MainWindowController {
        constructor(targetWindow) {
            this.window = targetWindow || window;
            this.doc = this.window.document;
            this.comm = new CommunicationManager('main');
            this.chatAreas = {};
            this.layout = SettingsManager.getSettings().layout || 2;
        }

        init() {
            this.injectUI();
            this.comm.startMainWindow();
            this.comm.on('provider_joined', (data) => this.addChatArea(data));
            this.comm.on('response', (data) => this.handleResponse(data));

            // Load existing from registry
            const registry = this.comm.getRegistry();
            Object.keys(registry).forEach(tid => {
                 this.addChatArea({ tabId: tid, info: registry[tid] });
            });

            console.log("[MultiAI] Main Window Initialized");
        }

        injectUI() {
            const css = `
                body { font-family: sans-serif; margin: 0; padding: 0; display: flex; flex-direction: column; height: 100vh; }
                header { background: #f0f0f0; padding: 10px; display: flex; align-items: center; border-bottom: 1px solid #ccc; }
                .title { font-weight: bold; font-size: 1.2em; margin-right: 20px; }
                .controls { flex: 1; display: flex; gap: 10px; }
                .grid { display: grid; flex: 1; gap: 10px; padding: 10px; overflow: hidden; background: #e0e0e0; }
                .chat-area { background: #fff; border-radius: 5px; display: flex; flex-direction: column; overflow: hidden; }
                .chat-header { background: #eee; padding: 5px 10px; font-weight: bold; display: flex; justify-content: space-between; }
                .chat-content { flex: 1; overflow-y: auto; padding: 10px; }
                .chat-message { margin-bottom: 10px; padding: 5px; border-radius: 4px; }
                .user-message { background: #dcf8c6; align-self: flex-end; }
                .ai-message { background: #f1f0f0; }
                .input-bar { padding: 10px; background: #fff; border-top: 1px solid #ccc; display: flex; gap: 10px; }
                textarea { flex: 1; padding: 8px; border: 1px solid #ccc; border-radius: 4px; resize: none; height: 50px; }
                button { padding: 0 20px; cursor: pointer; background: #007bff; color: white; border: none; border-radius: 4px; }
                button:hover { background: #0056b3; }

                /* Modal */
                .modal-overlay { position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); display: flex; justify-content: center; align-items: center; z-index: 1000; }
                .modal { background: white; padding: 20px; border-radius: 8px; min-width: 400px; max-height: 80vh; overflow-y: auto; display: flex; flex-direction: column; gap: 10px; }
                .provider-row { display: flex; gap: 5px; align-items: center; margin-bottom: 5px; }
                .provider-row input { padding: 5px; border: 1px solid #ccc; border-radius: 4px; }
            `;

            this.doc.open();
            this.doc.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <title>${Utils.getLangText('multipleAiChat')}</title>
                    <style>${css}</style>
                </head>
                <body>
                    <header>
                        <div class="title">${Utils.getLangText('multipleAiChat')}</div>
                        <div class="controls">
                            <button id="layout-btn">${Utils.getLangText('layout')}: ${this.layout}</button>
                            <button id="settings-btn">${Utils.getLangText('settings')}</button>
                        </div>
                    </header>
                    <div class="grid" id="chat-grid"></div>
                    <div class="input-bar">
                        <textarea id="prompt-input" placeholder="${Utils.getLangText('send')}..."></textarea>
                        <button id="send-btn">${Utils.getLangText('send')}</button>
                    </div>
                </body>
                </html>
            `);
            this.doc.close();

            // Bind Events
            const doc = this.doc;
            doc.getElementById('send-btn').addEventListener('click', () => this.sendPrompt());
            doc.getElementById('settings-btn').addEventListener('click', () => this.openSettings());
            doc.getElementById('layout-btn').addEventListener('click', () => {
                this.layout = this.layout === 2 ? 3 : (this.layout === 3 ? 4 : (this.layout === 4 ? 6 : (this.layout === 6 ? 1 : 2)));
                SettingsManager.saveSettings({ ...SettingsManager.getSettings(), layout: this.layout });
                this.updateLayout();
                doc.getElementById('layout-btn').textContent = `${Utils.getLangText('layout')}: ${this.layout}`;
            });

            this.updateLayout();
        }

        updateLayout() {
            const grid = this.doc.getElementById('chat-grid');
            let cols = 2;
            if (this.layout === 1) cols = 1;
            else if (this.layout === 3) cols = 3;
            else if (this.layout === 4) cols = 2;
            else if (this.layout === 6) cols = 3;
            grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
        }

        addChatArea(data) {
            const { tabId, info } = data;
            if (this.chatAreas[tabId]) return;

            const grid = this.doc.getElementById('chat-grid');
            const area = Utils.createElement('div', { class: 'chat-area', id: `area-${tabId}` }, [
                Utils.createElement('div', { class: 'chat-header' }, [info.name || 'AI']),
                Utils.createElement('div', { class: 'chat-content' })
            ]);

            grid.appendChild(area);
            this.chatAreas[tabId] = area;
        }

        handleResponse(data) {
            const { tabId, answer, type } = data;
            const area = this.chatAreas[tabId];
            if (area) {
                const content = area.querySelector('.chat-content');
                if (type === 'answer') {
                    content.innerHTML = answer;
                    content.scrollTop = content.scrollHeight;
                }
            }
        }

        sendPrompt() {
            const input = this.doc.getElementById('prompt-input');
            const message = input.value.trim();
            if (!message) return;

            const chatId = Utils.generateId('chat');
            this.comm.sendBroadcast({
                type: 'chat',
                chatId: chatId,
                message: message
            });

            input.value = '';
        }

        openSettings() {
            const overlay = Utils.createElement('div', { class: 'modal-overlay' });
            const modal = Utils.createElement('div', { class: 'modal' }, [
                Utils.createElement('h3', {}, [Utils.getLangText('manageProviders')]),
                Utils.createElement('div', { id: 'providers-list' }),
                Utils.createElement('button', {
                    onclick: () => this.addProviderRow(null, overlay)
                }, [Utils.getLangText('addProvider')]),
                Utils.createElement('div', { style: 'display:flex; justify-content:flex-end; gap:10px; margin-top:20px;' }, [
                    Utils.createElement('button', { onclick: () => overlay.remove() }, [Utils.getLangText('close')])
                ])
            ]);

            overlay.appendChild(modal);
            this.doc.body.appendChild(overlay);
            this.renderProvidersList(modal.querySelector('#providers-list'));
        }

        renderProvidersList(container) {
            container.innerHTML = '';
            const settings = SettingsManager.getSettings();
            settings.providers.forEach((p, index) => {
                const row = Utils.createElement('div', { class: 'provider-row' }, [
                    Utils.createElement('input', { value: p.name, onchange: (e) => this.updateProvider(index, { ...p, name: e.target.value }) }),
                    Utils.createElement('input', { value: p.url, style: 'flex:1', onchange: (e) => this.updateProvider(index, { ...p, url: e.target.value }) }),
                    Utils.createElement('button', {
                        style: 'background:red; color:white; border:none; border-radius:4px; padding:5px;',
                        onclick: () => {
                            SettingsManager.removeProvider(index);
                            this.renderProvidersList(container);
                        }
                    }, [Utils.getLangText('remove')])
                ]);
                container.appendChild(row);
            });
        }

        updateProvider(index, newP) {
            SettingsManager.updateProvider(index, newP);
        }

        addProviderRow(p, overlay) {
            SettingsManager.addProvider({ name: "New AI", url: "https://" });
            this.renderProvidersList(overlay.querySelector('#providers-list'));
        }
    }

    /**
     * Main Entry
     */
    function main() {
        if (window.name === 'multi-ai-sync-chat-window') {
            return;
        }

        const controller = new InjectionController();
        controller.init();
    }

    if (document.readyState === 'complete') {
        setTimeout(main, 1000);
    } else {
        window.addEventListener('load', () => setTimeout(main, 1000));
    }

})();
