/**
 * SafeProxy - 安全代理管理器
 * 后台服务工作线程
 * 完全原生 JavaScript 实现，无外部依赖
 */

// 默认配置
const DEFAULT_CONFIG = {
  activeProfile: 'direct',
  profiles: {
    'direct': {
      id: 'direct',
      type: 'direct',
      name: '直接连接',
      desc: '所有连接不经过代理',
      builtin: true
    },
    'system': {
      id: 'system',
      type: 'system',
      name: '系统代理',
      desc: '使用操作系统代理设置',
      builtin: true
    }
  }
};

// 初始化
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    console.log('[SafeProxy] 首次安装，初始化默认配置');
    await chrome.storage.local.set(DEFAULT_CONFIG);
    await applyProxyConfig('direct');
  }
});

// 启动时加载配置
chrome.runtime.onStartup.addListener(async () => {
  console.log('[SafeProxy] 浏览器启动，恢复代理配置');
  const config = await chrome.storage.local.get(['activeProfile']);
  if (config.activeProfile) {
    await applyProxyConfig(config.activeProfile);
  }
});

/**
 * 应用代理配置
 * @param {string} profileId - 配置文件ID
 */
async function applyProxyConfig(profileId) {
  try {
    const config = await chrome.storage.local.get(['profiles']);
    const profiles = config.profiles || DEFAULT_CONFIG.profiles;
    const profile = profiles[profileId];
    
    if (!profile) {
      console.error('[SafeProxy] 配置文件不存在:', profileId);
      return;
    }
    
    console.log('[SafeProxy] 应用配置:', profile.name);
    
    let proxyConfig;
    
    switch (profile.type) {
      case 'direct':
        proxyConfig = { mode: 'direct' };
        break;
        
      case 'system':
        proxyConfig = { mode: 'system' };
        break;
        
      case 'fixed':
        proxyConfig = buildFixedProxyConfig(profile);
        break;
        
      case 'auto':
        proxyConfig = buildAutoProxyConfig(profile, profiles);
        break;
        
      default:
        console.error('[SafeProxy] 未知配置类型:', profile.type);
        return;
    }
    
    await chrome.proxy.settings.set({
      value: proxyConfig,
      scope: 'regular'
    });
    
    // 更新图标徽章
    await updateBadge(profile);
    
    console.log('[SafeProxy] 配置已应用:', profile.name);
    
  } catch (error) {
    console.error('[SafeProxy] 应用配置失败:', error);
  }
}

/**
 * 构建固定代理配置
 */
function buildFixedProxyConfig(profile) {
  const rules = {};
  
  // 支持不同协议的代理设置
  if (profile.http) {
    rules.proxyForHttp = {
      scheme: 'http',
      host: profile.http.host,
      port: parseInt(profile.http.port) || 80
    };
  }
  
  if (profile.https) {
    rules.proxyForHttps = {
      scheme: 'https',
      host: profile.https.host,
      port: parseInt(profile.https.port) || 443
    };
  }
  
  if (profile.socks4) {
    rules.proxyForHttp = {
      scheme: 'socks4',
      host: profile.socks4.host,
      port: parseInt(profile.socks4.port) || 1080
    };
    rules.proxyForHttps = {
      scheme: 'socks4',
      host: profile.socks4.host,
      port: parseInt(profile.socks4.port) || 1080
    };
  }
  
  if (profile.socks5) {
    rules.proxyForHttp = {
      scheme: 'socks5',
      host: profile.socks5.host,
      port: parseInt(profile.socks5.port) || 1080
    };
    rules.proxyForHttps = {
      scheme: 'socks5',
      host: profile.socks5.host,
      port: parseInt(profile.socks5.port) || 1080
    };
  }
  
  // 如果只有一个通用代理设置
  if (profile.singleProxy) {
    rules.singleProxy = {
      scheme: profile.singleProxy.scheme || 'http',
      host: profile.singleProxy.host,
      port: parseInt(profile.singleProxy.port) || 80
    };
  }
  
  // 旁路列表
  if (profile.bypassList && profile.bypassList.length > 0) {
    rules.bypassList = profile.bypassList;
  }
  
  return {
    mode: 'fixed_servers',
    rules: rules
  };
}

/**
 * 构建自动切换代理配置 (PAC)
 */
function buildAutoProxyConfig(profile, allProfiles) {
  const pacScript = generatePacScript(profile.rules || [], allProfiles);
  
  return {
    mode: 'pac_script',
    pacScript: {
      data: pacScript
    }
  };
}

/**
 * 生成 PAC 脚本
 */
function generatePacScript(rules, profiles) {
  let conditions = [];
  
  for (const rule of rules) {
    const condition = generateRuleCondition(rule);
    const targetProfile = profiles[rule.profileId];
    
    if (targetProfile) {
      let proxyString = 'DIRECT';
      
      if (targetProfile.type === 'fixed' && targetProfile.singleProxy) {
        const scheme = targetProfile.singleProxy.scheme.toLowerCase();
        const host = targetProfile.singleProxy.host;
        const port = targetProfile.singleProxy.port;
        // PAC 脚本中代理协议名称
        const pacScheme = scheme === 'http' || scheme === 'https' ? 'PROXY' : scheme.toUpperCase();
        proxyString = `${pacScheme} ${host}:${port}`;
      } else if (targetProfile.type === 'fixed') {
        // 使用 HTTP 代理作为默认
        if (targetProfile.http) {
          proxyString = `PROXY ${targetProfile.http.host}:${targetProfile.http.port}`;
        }
      }
      
      conditions.push({ condition, proxy: proxyString });
    }
  }
  
  // 生成 PAC 脚本
  const conditionsCode = conditions.map((c, index) => {
    return `  // Rule ${index + 1}
  if (${c.condition}) {
    return "${c.proxy}";
  }`;
  }).join('\n');
  
  return `function FindProxyForURL(url, host) {
${conditionsCode}
  
  // Default: DIRECT
  return "DIRECT";
}`;
}

/**
 * 生成规则条件
 */
function generateRuleCondition(rule) {
  const pattern = rule.pattern || '';
  const conditionType = rule.conditionType || 'urlWildcard';
  
  switch (conditionType) {
    case 'urlWildcard':
      return generateWildcardCondition(pattern, 'url');
      
    case 'hostWildcard':
      return generateWildcardCondition(pattern, 'host');
      
    case 'urlRegex':
      return generateRegexCondition(pattern, 'url');
      
    case 'hostRegex':
      return generateRegexCondition(pattern, 'host');
      
    default:
      return 'false';
  }
}

/**
 * 生成通配符条件
 */
function generateWildcardCondition(pattern, type) {
  // 将通配符转换为正则表达式
  let regex = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')  // 转义特殊字符
    .replace(/\*/g, '.*')                      // * 匹配任意字符
    .replace(/\?/g, '.');                      // ? 匹配单个字符
  
  if (type === 'host') {
    return `shExpMatch(host, "${pattern}")`;
  } else {
    return `shExpMatch(url, "${pattern}")`;
  }
}

/**
 * 生成正则条件
 */
function generateRegexCondition(pattern, type) {
  // PAC 中可以使用正则表达式
  if (type === 'host') {
    return `/${pattern}/.test(host)`;
  } else {
    return `/${pattern}/.test(url)`;
  }
}

/**
 * 更新扩展图标徽章
 */
async function updateBadge(profile) {
  const text = getProfileShortName(profile);
  const color = getProfileColor(profile);
  
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
}

/**
 * 获取配置简称
 */
function getProfileShortName(profile) {
  if (!profile) return '?';
  
  switch (profile.type) {
    case 'direct':
      return 'D';
    case 'system':
      return 'S';
    case 'fixed':
      return 'P';
    case 'auto':
      return 'A';
    default:
      return profile.name ? profile.name.charAt(0).toUpperCase() : '?';
  }
}

/**
 * 获取配置颜色
 */
function getProfileColor(profile) {
  if (!profile) return '#666666';
  
  switch (profile.type) {
    case 'direct':
      return '#4CAF50';  // 绿色
    case 'system':
      return '#2196F3';  // 蓝色
    case 'fixed':
      return '#FF9800';  // 橙色
    case 'auto':
      return '#9C27B0';  // 紫色
    default:
      return '#666666';
  }
}

// 监听来自 popup 和 options 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    try {
      switch (message.action) {
        case 'getConfig':
          const config = await chrome.storage.local.get(['activeProfile', 'profiles']);
          sendResponse({ success: true, data: config });
          break;
          
        case 'setActiveProfile':
          await chrome.storage.local.set({ activeProfile: message.profileId });
          await applyProxyConfig(message.profileId);
          sendResponse({ success: true });
          break;
          
        case 'saveProfile':
          const currentConfig = await chrome.storage.local.get(['profiles']);
          const profiles = currentConfig.profiles || DEFAULT_CONFIG.profiles;
          profiles[message.profile.id] = message.profile;
          await chrome.storage.local.set({ profiles });
          sendResponse({ success: true });
          break;
          
        case 'deleteProfile':
          const delConfig = await chrome.storage.local.get(['profiles', 'activeProfile']);
          const allProfiles = delConfig.profiles || DEFAULT_CONFIG.profiles;
          
          if (allProfiles[message.profileId] && !allProfiles[message.profileId].builtin) {
            delete allProfiles[message.profileId];
            await chrome.storage.local.set({ profiles: allProfiles });
            
            // 如果删除的是当前激活的配置，切换到直接连接
            if (delConfig.activeProfile === message.profileId) {
              await chrome.storage.local.set({ activeProfile: 'direct' });
              await applyProxyConfig('direct');
            }
          }
          sendResponse({ success: true });
          break;
          
        case 'exportConfig':
          const exportConfig = await chrome.storage.local.get(['profiles']);
          sendResponse({ success: true, data: exportConfig.profiles });
          break;
          
        case 'importConfig':
          if (message.profiles) {
            // 保留内置配置
            const mergedProfiles = { ...DEFAULT_CONFIG.profiles };
            for (const [id, profile] of Object.entries(message.profiles)) {
              if (!profile.builtin) {
                mergedProfiles[id] = profile;
              }
            }
            await chrome.storage.local.set({ profiles: mergedProfiles });
            sendResponse({ success: true });
          } else {
            sendResponse({ success: false, error: 'Invalid config data' });
          }
          break;
          
        case 'getCurrentProfile':
          const currConfig = await chrome.storage.local.get(['activeProfile', 'profiles']);
          const profile = currConfig.profiles?.[currConfig.activeProfile];
          sendResponse({ 
            success: true, 
            data: { 
              activeProfileId: currConfig.activeProfile,
              profile: profile 
            } 
          });
          break;
          
        default:
          sendResponse({ success: false, error: 'Unknown action' });
      }
    } catch (error) {
      console.error('[SafeProxy] Message handler error:', error);
      sendResponse({ success: false, error: error.message });
    }
  })();
  
  return true;  // 保持消息通道开放
});

// 监听代理错误
chrome.proxy.onProxyError.addListener((details) => {
  console.error('[SafeProxy] 代理错误:', details);
});

console.log('[SafeProxy] 后台服务工作线程已启动');
