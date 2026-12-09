/***
 * Clash Party (Mihomo Party) 全局覆写脚本
 * 按 Egern 配置改造并针对桌面端 Mihomo 精简去重（无真实节点/订阅信息，无 Egern 模块插件）
 *
 * 使用说明：
 * 1. 在 Clash Party -> 覆写 中导入本脚本并绑定到你的订阅。
 * 2. 如需给 `Jc-Lxy` / `Jc-Xsy` 挂载独立订阅，只需在本地修改下方 `externalSubscriptions` 中的占位符为真实链接；
 *    公开仓库请始终保持占位符，切勿提交真实订阅链接。
 * 3. 若需对应 Egern 的 `vif_only: true`，请在 Clash Party 界面开启虚拟网卡（TUN 模式）。
 * 4. 在 Clash Party 的 DNS 设置中请避免开启会强行覆盖覆写脚本的开关。
 */

/**
 * 独立机场订阅链接配置（公开仓库保持占位符；本地使用时替换为真实 https://... 订阅链接即可生效）
 * - 填写真实链接：自动创建独立 proxy-provider，对应策略组内仅显示该订阅的全部节点（不含其他节点或策略组，且不混入其他组）
 * - 保持占位符或留空：对应策略组自动以 DIRECT 占位，不发起无效请求、Mihomo 启动不报错
 */
const externalSubscriptions = {
  "Jc-Lxy": "YOUR_JC_LXY_SUBSCRIBE_URL",
  "Jc-Xsy": "YOUR_JC_XSY_SUBSCRIBE_URL",
};

/**
 * 屏蔽公网 UDP 443（QUIC/HTTP3）开关，强制回退到更稳定的 TCP
 */
const blockQuic = true;

/**
 * 测速地址（对应 Egern `proxy_latency_test_url` / `direct_latency_test_url`）
 */
const proxyLatencyTestUrl = "http://www.gstatic.com/generate_204";
const directLatencyTestUrl = "http://connectivitycheck.platform.hicloud.com/generate_204";

/**
 * DNS 上游配置
 */
const defaultDNS = ["system", "223.5.5.5", "119.29.29.29"];

const domesticDNS = [
  "https://dns.alidns.com/dns-query",
  "https://doh.pub/dns-query",
];

const foreignDNS = [
  "https://1.1.1.1/dns-query",
  "https://8.8.8.8/dns-query",
];

/**
 * DNS 分流域名（与下方 `rule-set:Apple,Microsoft,PayPal,ChinaDomain` 互补去重）
 */
const systemDnsDomains = ["+.local", "+.lan", "+.home", "+.arpa"];

// 仅保留 `Apple / Microsoft / PayPal / ChinaDomain` 规则集尚未收录的国内/直连后缀
const domesticDnsDomains = [
  "+.cn",
  // Apple / Microsoft / PayPal 规则集补漏
  "+.icloud-content.com",
  "+.msftncsi.com",
  "+.braintree-api.com",
  "+.cardinalcommerce.com",
  // 小红书 & 字节国内 / 火山引擎 / 抖音
  "+.xhscdn.net",
  "+.bytedapm.com",
  "+.volcimagex.com",
  "+.volcvod.com",
  "+.volcvideo.com",
  "+.volcfcdn.com",
  "+.volcfcdnbyte.com",
  "+.volcgslb.com",
  "+.volcdn.com",
  "+.volcengineapi.com",
  "+.tobsnssdk.com",
  "+.searchpstatp.com",
  "+.searchstatic.com",
  "+.searchtoutiaolive.com",
  "+.douyinfe.com",
  "+.douyincdn.net",
  "+.bytemastatic.com",
  "+.volcmms.com",
];

// 仅保留确实存在于 `ChinaDomain.list` 中的 TikTok/字节海外域名，且必须位于 `rule-set:` 之前
const foreignDnsDomains = [
  "+.ibyteimg.com",
  "+.ipstatp.com",
  "+.sgpstatp.com",
  "+.ibytedtos.com",
  "+.byteoversea.com",
  "+.tiktok.com",
  "+.tiktokv.com",
  "+.tiktokcdn.com",
];

/**
 * Fake-IP 过滤列表（仅保留桌面端所需项：本地、Windows 连通性检测、QQ 快捷登录、STUN、抖音字节、PayPal）
 */
const fakeIpFilter = [
  "*",
  "+.lan",
  "+.local",
  "+.msftconnecttest.com",
  "+.msftncsi.com",
  "localhost.ptlogin2.qq.com",
  "stun.l.google.com",
  "+.douyin.com",
  "+.iesdouyin.com",
  "+.amemv.com",
  "+.snssdk.com",
  "+.zijieapi.com",
  "+.ecombdapi.com",
  "+.bdurl.net",
  "+.bytedns.net",
  "+.bytedance.com",
  "+.bytedance.net",
  "+.pstatp.com",
  "+.paypal.com",
  "+.paypalobjects.com",
  "+.paypal.cn",
  "+.paypal.com.cn",
  "+.braintreegateway.com",
  "+.braintree-api.com",
  "+.cardinalcommerce.com",
];

/**
 * 固定 DoH 服务器 IP，防止首次解析环路
 */
function buildHostsConfig() {
  return {
    "dns.alidns.com": ["223.5.5.5", "223.6.6.6"],
    "doh.pub": ["1.12.12.12", "120.53.53.53"],
  };
}

/**
 * DNS 配置
 */
function buildDnsConfig() {
  return {
    enable: true,
    listen: "0.0.0.0:1053",
    ipv6: false,
    "prefer-h3": false,
    "use-hosts": true,
    "use-system-hosts": true,
    "respect-rules": true,
    "cache-algorithm": "arc",
    "enhanced-mode": "fake-ip",
    "fake-ip-range": "198.18.0.1/16",
    "fake-ip-filter": [...fakeIpFilter],
    "default-nameserver": [...defaultDNS],
    "proxy-server-nameserver": [...domesticDNS],
    "direct-nameserver": [...domesticDNS],
    "direct-nameserver-follow-policy": true,
    nameserver: [...foreignDNS],
    "nameserver-policy": {
      [systemDnsDomains.join(",")]: "system",
      [domesticDnsDomains.join(",")]: [...domesticDNS],
      [foreignDnsDomains.join(",")]: [...foreignDNS],
      "rule-set:AI": [...foreignDNS],
      "rule-set:Apple,Microsoft,PayPal,ChinaDomain": [...domesticDNS],
    },
  };
}

/**
 * 独立机场订阅源构造（仅当对应链接替换为真实 http(s) URL 时才注册 proxy-provider，且与其他策略组严格隔离）
 */
function getExternalProviderName(groupName) {
  return `Provider-${groupName}`;
}

function isValidSubscriptionUrl(url) {
  return (
    typeof url === "string" &&
    /^https?:\/\//i.test(url.trim()) &&
    !url.includes("YOUR_JC_")
  );
}

function buildExtraProxyProviders() {
  const providers = {};
  for (const [groupName, rawUrl] of Object.entries(externalSubscriptions)) {
    if (!isValidSubscriptionUrl(rawUrl)) continue;
    providers[getExternalProviderName(groupName)] = {
      type: "http",
      url: rawUrl.trim(),
      interval: 86400,
      "health-check": {
        enable: true,
        url: proxyLatencyTestUrl,
        interval: 300,
        timeout: 5000,
        lazy: true,
      },
    };
  }
  return providers;
}

/**
 * 策略组配置
 * - 主订阅节点通过 `include-all-proxies: true`（及原有 `proxy-providers`）读取，彻底隔离独立机场 provider
 * - `Jc-Lxy` / `Jc-Xsy`：配置了真实链接时仅展示该订阅全部节点（无其他节点和策略组）；未配置时以 `DIRECT` 占位
 */
function buildProxyGroups(baseProviderNames, activeExtraProviders) {
  const qure = "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color";
  const wool = "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps";
  const airportIcon = "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/Twoandz9/Fishchip.png";

  const baseInclude =
    baseProviderNames.length > 0
      ? { "include-all-proxies": true, use: [...baseProviderNames] }
      : { "include-all-proxies": true };

  const makeSelect = (name, proxies, icon, extra = {}) => ({
    name,
    type: "select",
    url: proxyLatencyTestUrl,
    proxies,
    ...baseInclude,
    icon,
    ...extra,
  });

  const makeAirportGroup = (name) => {
    const providerName = getExternalProviderName(name);
    if (activeExtraProviders[providerName]) {
      return {
        name,
        type: "select",
        url: proxyLatencyTestUrl,
        use: [providerName],
        icon: airportIcon,
      };
    }
    return {
      name,
      type: "select",
      url: proxyLatencyTestUrl,
      proxies: ["DIRECT"],
      icon: airportIcon,
    };
  };

  const makeRegion = (name, filter, icon) => ({
    name,
    type: "url-test",
    url: proxyLatencyTestUrl,
    interval: 300,
    timeout: 3000,
    tolerance: 50,
    lazy: true,
    "max-failed-times": 3,
    ...baseInclude,
    filter,
    icon,
    hidden: true,
  });

  const regions = ["香港节点", "台湾节点", "狮城节点", "日本节点", "美国节点"];
  const regionsSgFirst = ["狮城节点", "香港节点", "台湾节点", "日本节点", "美国节点"];
  const regionsAiOrder = ["狮城节点", "日本节点", "台湾节点", "美国节点", "香港节点"];
  const regionsHkSgOrder = ["香港节点", "狮城节点", "日本节点", "台湾节点", "美国节点"];

  return [
    makeSelect("兜底分流", ["代理节点", ...regions, "DIRECT"], `${qure}/Final.png`),
    makeSelect("代理节点", [...regionsHkSgOrder, "Jc-Lxy", "Jc-Xsy", "DIRECT"], `${qure}/Quantumult_X.png`),
    makeAirportGroup("Jc-Lxy"),
    makeAirportGroup("Jc-Xsy"),
    makeSelect("YouTube", ["代理节点", ...regions], `${wool}/YouTube_01.png`),
    makeSelect("Google 服务", ["代理节点", ...regionsSgFirst], `${qure}/Google_Search.png`),
    makeSelect("Telegram", ["狮城节点", "代理节点", "香港节点", "台湾节点", "日本节点", "美国节点"], `${qure}/Telegram.png`),
    makeSelect("AI", ["代理节点", ...regionsAiOrder], "https://raw.githubusercontent.com/Orz-3/mini/master/Color/OpenAI.png"),
    makeSelect("TikTok", ["代理节点", ...regionsAiOrder], `${wool}/TikTok_01.png`),
    makeSelect("Discord", ["狮城节点", "代理节点", "香港节点", "台湾节点", "日本节点", "美国节点"], `${wool}/Discord.png`),
    makeSelect("WhatApp", ["代理节点", ...regions], `${wool}/WhatsApp.png`),
    makeSelect("Spotify", ["狮城节点", "代理节点", "香港节点", "台湾节点", "日本节点", "美国节点"], `${qure}/Spotify.png`),
    makeSelect("推特消息", ["代理节点", ...regionsHkSgOrder], `${qure}/Twitter.png`),
    makeSelect("GitHub", ["代理节点", ...regionsSgFirst], `${wool}/github_00.png`),
    makeSelect("Binance", ["狮城节点", "代理节点", "香港节点", "台湾节点", "日本节点", "美国节点"], `${qure}/Cryptocurrency_1.png`),
    makeSelect("Apple", ["DIRECT", "代理节点", ...regions], `${qure}/Apple.png`),
    makeSelect("微软服务", ["DIRECT", "代理节点", ...regions], `${qure}/Microsoft.png`),
    makeSelect("BiliBili", ["DIRECT", "台湾节点", "香港节点", "代理节点", "狮城节点", "日本节点", "美国节点"], `${wool}/BiliBili.png`, { hidden: true }),
    makeSelect("PayPal", ["DIRECT", "代理节点", "香港节点", "狮城节点", "台湾节点", "日本节点", "美国节点"], `${qure}/PayPal.png`),
    makeSelect("Emby", ["DIRECT", "Jc-Xsy", "代理节点", ...regions], `${qure}/Emby.png`, { hidden: true }),
    makeSelect("China", ["DIRECT", "代理节点", ...regions], `${qure}/China.png`, { url: directLatencyTestUrl, hidden: true }),

    // 地区自动测速分组（默认折叠隐藏，供上方策略组调用）
    makeRegion("香港节点", "(?i)🇭🇰|香港|(\\b(HK|Hong)\\b)", `${qure}/Hong_Kong.png`),
    makeRegion("日本节点", "(?i)🇯🇵|日本|东京|(\\b(JP|Japan)\\b)", `${qure}/Japan.png`),
    makeRegion("狮城节点", "(?i)🇸🇬|新加坡|狮|(\\b(SG|Singapore)\\b)", `${qure}/Singapore.png`),
    makeRegion("美国节点", "(?i)🇺🇸|美国|洛杉矶|圣何塞|(\\b(US|United States)\\b)", `${qure}/United_States.png`),
    makeRegion("台湾节点", "(?i)🇨🇳|🇹🇼|台湾|(\\b(TW|Tai|Taiwan)\\b)", `${qure}/China.png`),

    {
      name: "AdBlock",
      type: "select",
      proxies: ["REJECT", "REJECT-DROP", "DIRECT"],
      icon: `${wool}/AdblockPlus.png`,
    },
  ];
}

/**
 * 规则集配置（Mihomo 自动按 URL 哈希缓存，无需手写 path）
 */
function buildRuleProviders() {
  const repcz = "https://raw.githubusercontent.com/Repcz/Tool/X/mihomo/Rules";
  const meta = "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/classical";

  const sources = {
    Lan: `${repcz}/Lan.list`,
    Ads_AWAvenue: `${repcz}/Ads_AWAvenue.list`,
    AI: `${meta}/category-ai-!cn.list`,
    YouTube: `${repcz}/YouTube.list`,
    Discord: `${meta}/discord.list`,
    Google: `${repcz}/Google.list`,
    Telegram: `${repcz}/Telegram.list`,
    Twitter: `${repcz}/Twitter.list`,
    WhatsApp: `${meta}/whatsapp.list`,
    TikTok: `${repcz}/TikTok.list`,
    Spotify: `${repcz}/Spotify.list`,
    Emby: `${repcz}/Emby.list`,
    Github: `${repcz}/Github.list`,
    Binance: `${meta}/binance.list`,
    PayPal: `${repcz}/PayPal.list`,
    Apple: `${repcz}/Apple.list`,
    Microsoft: `${repcz}/Microsoft.list`,
    Bilibili: `${repcz}/Bilibili.list`,
    ChinaDomain: `${repcz}/ChinaDomain.list`,
  };

  const providers = {};
  for (const [name, url] of Object.entries(sources)) {
    providers[name] = {
      type: "http",
      behavior: "classical",
      format: "text",
      interval: 86400,
      url,
    };
  }
  return providers;
}

/**
 * 分流规则（保持原有匹配优先级与字节/TikTok 复合规则）
 */
function buildRules() {
  const rules = [
    // Lan.list 内含无 no-resolve 的 IP-CIDR，附加 no-resolve 避免在首条规则对所有域名提前 DNS 解析
    "RULE-SET,Lan,DIRECT,no-resolve",
  ];

  if (blockQuic) {
    rules.push("AND,((NETWORK,UDP),(DST-PORT,443)),REJECT");
  }

  rules.push(
    // 自定义直连/代理域名
    "DOMAIN,superapi.buzz,代理节点",
    "DOMAIN,skyai.flyshop.chat,代理节点",
    "DOMAIN,dns.alidns.com,DIRECT",
    "DOMAIN,doh.pub,DIRECT",

    // TikTok Shared-Domain Overseas（字节共享域名中的海外特征）
    "AND,((OR,((DOMAIN-SUFFIX,byteimg.com),(DOMAIN-SUFFIX,bytedapm.com),(DOMAIN-SUFFIX,bytedance.com),(DOMAIN-SUFFIX,bytedance.net),(DOMAIN-SUFFIX,snssdk.com),(DOMAIN-SUFFIX,pstatp.com))),(OR,((DOMAIN-KEYWORD,-tt.byteimg.com),(DOMAIN-KEYWORD,-tt-ipv6.byteimg.com),(DOMAIN-KEYWORD,ttcdn-tos.),(DOMAIN-KEYWORD,-sg.),(DOMAIN-KEYWORD,-va.),(DOMAIN-KEYWORD,-useast),(DOMAIN-KEYWORD,-eu.),(DOMAIN-KEYWORD,-i18n.),(DOMAIN-KEYWORD,oversea)))),TikTok",

    // 抖音 / 字节国内直连（置于 Ads_AWAvenue 之前，防止广告规则误杀抖音初始化与 TNC）
    "DOMAIN,dig.bdurl.net,DIRECT",
    "DOMAIN,open.snssdk.com,DIRECT",
    "AND,((DOMAIN-KEYWORD,tnc),(OR,((DOMAIN-SUFFIX,bytedance.com),(DOMAIN-SUFFIX,bytedance.net),(DOMAIN-SUFFIX,snssdk.com),(DOMAIN-SUFFIX,zijieapi.com),(DOMAIN-SUFFIX,toutiaoapi.com)))),DIRECT",

    // 广告拦截（AWAvenue）
    "RULE-SET,Ads_AWAvenue,AdBlock",

    // 字节国内共享域名直连（置于 TikTok 规则集之前，避免国内字节流量被 TikTok.list 劫持）
    "DOMAIN-SUFFIX,bytedance.com,DIRECT",
    "DOMAIN-SUFFIX,bytedance.net,DIRECT",
    "DOMAIN-SUFFIX,bytedapm.com,DIRECT",
    "DOMAIN-SUFFIX,byteimg.com,DIRECT",
    "DOMAIN-SUFFIX,pstatp.com,DIRECT",

    // 应用与服务分流
    "RULE-SET,AI,AI",
    "RULE-SET,YouTube,YouTube",
    "RULE-SET,Discord,Discord",
    "RULE-SET,Google,Google 服务",
    "RULE-SET,Telegram,Telegram",
    "RULE-SET,Twitter,推特消息",
    "RULE-SET,WhatsApp,WhatApp",
    "RULE-SET,TikTok,TikTok",
    "RULE-SET,Spotify,Spotify",
    "RULE-SET,Emby,Emby",
    "RULE-SET,Github,GitHub",
    "RULE-SET,Binance,Binance",
    "RULE-SET,PayPal,PayPal",
    "DOMAIN-SUFFIX,paypal.cn,PayPal",
    "DOMAIN-SUFFIX,braintree-api.com,PayPal",
    "DOMAIN-SUFFIX,cardinalcommerce.com,PayPal",
    "RULE-SET,Apple,Apple",
    "RULE-SET,Microsoft,微软服务",
    "RULE-SET,Bilibili,BiliBili",

    // 国内域名与 CN IP（不加 no-resolve，对齐 Egern `no_resolve: false`）
    "RULE-SET,ChinaDomain,China",
    "GEOIP,CN,China",

    // 兜底分流
    "MATCH,兜底分流"
  );

  return rules;
}

// 程序入口
function main(config) {
  config = config && typeof config === "object" ? config : {};

  const proxyCount = Array.isArray(config.proxies) ? config.proxies.length : 0;
  const existingProviders =
    config["proxy-providers"] !== null &&
    typeof config["proxy-providers"] === "object"
      ? { ...config["proxy-providers"] }
      : {};
  const extraProviders = buildExtraProxyProviders();
  const extraProviderNameSet = new Set(
    Object.keys(externalSubscriptions).map(getExternalProviderName)
  );
  // 记录订阅原有的 proxy-providers，确保独立机场 provider 不会混入其他策略组
  const baseProviderNames = Object.keys(existingProviders).filter(
    (name) => !extraProviderNameSet.has(name)
  );
  const mergedProviders = {
    ...existingProviders,
    ...extraProviders,
  };

  if (proxyCount === 0 && Object.keys(mergedProviders).length === 0) {
    throw new Error("配置文件中未找到任何代理");
  }

  // 基础网络配置
  config["allow-lan"] = true;
  config["mode"] = "rule";
  config["ipv6"] = false;
  config["unified-delay"] = true;
  config["tcp-concurrent"] = true;
  config["keep-alive-interval"] = 1800;
  config["find-process-mode"] = "strict";

  config["profile"] = {
    "store-selected": true,
    "store-fake-ip": true,
  };

  // GeoIP（MMDB）与 ASN（Telegram.list / TikTok.list 含 IP-ASN 规则）
  config["geodata-mode"] = false;
  config["geo-auto-update"] = true;
  config["geo-update-interval"] = 24;
  config["geox-url"] = {
    mmdb: "https://raw.githubusercontent.com/Loyalsoldier/geoip/release/Country.mmdb",
    asn: "https://raw.githubusercontent.com/Loyalsoldier/geoip/release/GeoLite2-ASN.mmdb",
  };

  // Hosts、DNS 与域名嗅探
  config["hosts"] = buildHostsConfig();
  config["dns"] = buildDnsConfig();
  config["sniffer"] = {
    enable: true,
    "force-dns-mapping": true,
    "parse-pure-ip": true,
    "override-destination": false,
    sniff: {
      TLS: { ports: [443, 8443] },
      HTTP: { ports: [80, "8080-8880"] },
      QUIC: { ports: [443, 8443] },
    },
  };

  // 合并独立订阅源（未填真实链接时不写入空 proxy-providers），并覆写策略组、规则集与规则
  if (Object.keys(mergedProviders).length > 0) {
    config["proxy-providers"] = mergedProviders;
  }
  config["proxy-groups"] = buildProxyGroups(baseProviderNames, extraProviders);
  config["rule-providers"] = buildRuleProviders();
  config["rules"] = buildRules();

  return config;
}
