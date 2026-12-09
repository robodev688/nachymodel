/***
 * Clash Party (Mihomo Party) 全局覆写脚本
 * 按 Egern 配置文件改造（仅包含网络、DNS、Hosts、策略组与分流规则，不含任何节点/订阅信息与 Egern 模块插件）
 *
 * 使用说明：
 * 1. 在 Clash Party -> 覆写 中新建/导入本脚本，并绑定到你的订阅配置。
 * 2. 所有节点与订阅源均直接读取当前 Clash Party 订阅中的 `proxies` / `proxy-providers`（通过 `include-all: true` 动态汇总与按地区筛选）。
 * 3. 若需对应 Egern 的 `vif_only: true`，请在 Clash Party 界面开启虚拟网卡（TUN 模式）。
 * 4. 在 Clash Party 的 DNS 设置中请避免开启与覆写冲突的 GUI 强行覆盖选项。
 */

/**
 * 整个脚本的总开关，在 Clash Party / Mihomo Party 使用时请保持为 true
 * true = 启用策略组与分流规则覆写
 * false = 仅保留基础网络 / DNS / Hosts / GeoIP 配置
 */
const enable = true;

/**
 * 屏蔽公网 UDP 443（QUIC/HTTP3）开关
 * Egern 中所有代理均开启了 `block_quic: true`；
 * Mihomo 无单节点 `block_quic` 字段，故通过规则在局域网规则后拦截公网 UDP 443，强制回退到更稳定的 TCP
 */
const blockQuic = true;

/**
 * 测速地址（对应 Egern `proxy_latency_test_url` / `direct_latency_test_url`）
 */
const proxyLatencyTestUrl = "http://www.gstatic.com/generate_204";
const directLatencyTestUrl = "http://connectivitycheck.platform.hicloud.com/generate_204";

/**
 * DNS 上游配置
 * - defaultDNS: 引导解析 DoH 域名，对应 Egern `dns.bootstrap`
 * - domesticDNS: 国内 DoH，对应 Egern `Domestic-DNS` & `proxy_nameservers`
 * - foreignDNS: 国外 DoH，对应 Egern `Foreign-DNS`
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
 * DNS 分流域名列表（严格保持 Egern `dns.forward` 的顺序：
 * 本地 -> 国内直连域名 -> TikTok/字节海外域名 -> ChinaDomain 规则集 -> 默认 Foreign-DNS）
 */
const systemDnsDomains = [
  "+.local",
  "+.lan",
  "+.home",
  "+.arpa",
];

const domesticDnsDomains = [
  "+.cn",
  // Apple
  "+.apple.com",
  "+.aaplimg.com",
  "+.cdn-apple.com",
  "+.icloud-content.com",
  "+.apple-dns.net",
  "+.itunes.com",
  "+.me.com",
  // Microsoft
  "+.microsoft.com",
  "+.live.com",
  "+.office.com",
  "+.office365.com",
  "+.windows.com",
  "+.windowsupdate.com",
  "+.msftconnecttest.com",
  "+.msftncsi.com",
  "+.msedge.net",
  "+.msecnd.net",
  "+.microsoftonline.com",
  "+.sharepoint.com",
  "+.onedrive.com",
  "+.livefilestore.com",
  "+.bing.com",
  "+.sfx.ms",
  "+.azureedge.net",
  "+.msn.com",
  // 小红书 & 字节国内/火山引擎/抖音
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
  "+.bdurl.net",
  "+.douyinfe.com",
  "+.douyincdn.net",
  "+.bytemastatic.com",
  "+.volcmms.com",
  // PayPal & 支付风控
  "+.paypal.com",
  "+.paypalobjects.com",
  "+.paypal.cn",
  "+.paypal.com.cn",
  "+.paypal.me",
  "+.braintreegateway.com",
  "+.braintree-api.com",
  "+.cardinalcommerce.com",
];

// 必须位于 `rule-set:ChinaDomain` 之前（ChinaDomain.list 中包含部分 TikTok 域名）
const foreignDnsDomains = [
  "+.ibyteimg.com",
  "+.ipstatp.com",
  "+.sgpstatp.com",
  "+.sgsnssdk.com",
  "+.isnssdk.com",
  "+.ibytedtos.com",
  "+.byteoversea.com",
  "+.byteoversea.net",
  "+.ttwstatic.com",
  "+.tiktok.com",
  "+.tiktokv.com",
  "+.tiktokcdn.com",
];

/**
 * Fake-IP 过滤列表（对应 Egern `real_ip_domains`；Mihomo 中 `+.` 等价于多级子域通配）
 */
const fakeIpFilter = [
  "*",
  "+.lan",
  "+.local",
  "+.msftconnecttest.com",
  "+.msftncsi.com",
  "localhost.ptlogin2.qq.com",
  "easy-login.10099.com.cn",
  "+.srv.nintendo.net",
  "+.stun.playstation.net",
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
 * Hosts 静态映射（对应 Egern `dns.hosts`，支持 CNAME 与固定 DoH IP 防止解析环路）
 */
function buildHostsConfig() {
  return {
    "iosapps.itunes.apple.com": "iosapps.itunes.apple.com.download.ks-cdn.com",
    "dns.alidns.com": ["223.5.5.5", "223.6.6.6"],
    "doh.pub": ["1.12.12.12", "120.53.53.53"],
  };
}

/**
 * DNS 相关配置
 */
function buildDnsConfig(includeRuleSetPolicy) {
  const nameserverPolicy = {
    [systemDnsDomains.join(",")]: "system",
    [domesticDnsDomains.join(",")]: [...domesticDNS],
    [foreignDnsDomains.join(",")]: [...foreignDNS],
  };

  if (includeRuleSetPolicy) {
    nameserverPolicy["rule-set:ChinaDomain"] = [...domesticDNS];
  }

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
    "nameserver-policy": nameserverPolicy,
  };
}

/**
 * 策略组通用配置
 */
const groupBaseOption = {
  interval: 300,
  timeout: 3000,
  url: proxyLatencyTestUrl,
  lazy: true,
  "max-failed-times": 3,
  hidden: false,
};

/**
 * 策略组配置（不包含任何硬编码节点或订阅，全部通过 `include-all: true` 动态读取订阅节点；
 * 地区分组将 Egern `smart` 映射为 Mihomo 原生 `url-test` 并沿用原正则表达式筛选）
 */
function buildProxyGroups() {
  const autoRegionBase = {
    ...groupBaseOption,
    type: "url-test",
    tolerance: 50,
    "include-all": true,
    hidden: true,
  };

  return [
    {
      ...groupBaseOption,
      name: "兜底分流",
      type: "select",
      proxies: [
        "代理节点",
        "香港节点",
        "台湾节点",
        "狮城节点",
        "日本节点",
        "美国节点",
        "DIRECT",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Final.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "代理节点",
      type: "select",
      proxies: [
        "香港节点",
        "狮城节点",
        "日本节点",
        "台湾节点",
        "美国节点",
        "DIRECT",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Quantumult_X.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "YouTube",
      type: "select",
      proxies: [
        "代理节点",
        "香港节点",
        "台湾节点",
        "狮城节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps/YouTube_01.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "Google 服务",
      type: "select",
      proxies: [
        "代理节点",
        "狮城节点",
        "香港节点",
        "台湾节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Google_Search.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "Telegram",
      type: "select",
      proxies: [
        "狮城节点",
        "代理节点",
        "香港节点",
        "台湾节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Telegram.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "AI",
      type: "select",
      proxies: [
        "代理节点",
        "狮城节点",
        "日本节点",
        "台湾节点",
        "美国节点",
        "香港节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Orz-3/mini/master/Color/OpenAI.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "TikTok",
      type: "select",
      proxies: [
        "代理节点",
        "狮城节点",
        "日本节点",
        "台湾节点",
        "美国节点",
        "香港节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps/TikTok_01.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "Discord",
      type: "select",
      proxies: [
        "狮城节点",
        "代理节点",
        "香港节点",
        "台湾节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps/Discord.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "WhatApp",
      type: "select",
      proxies: [
        "代理节点",
        "香港节点",
        "台湾节点",
        "狮城节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps/WhatsApp.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "Spotify",
      type: "select",
      proxies: [
        "狮城节点",
        "代理节点",
        "香港节点",
        "台湾节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Spotify.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "推特消息",
      type: "select",
      proxies: [
        "代理节点",
        "香港节点",
        "狮城节点",
        "日本节点",
        "台湾节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Twitter.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "GitHub",
      type: "select",
      proxies: [
        "代理节点",
        "狮城节点",
        "香港节点",
        "台湾节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps/github_00.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "Binance",
      type: "select",
      proxies: [
        "狮城节点",
        "代理节点",
        "香港节点",
        "台湾节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Cryptocurrency_1.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "Apple",
      type: "select",
      proxies: [
        "DIRECT",
        "代理节点",
        "香港节点",
        "台湾节点",
        "狮城节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Apple.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "微软服务",
      type: "select",
      proxies: [
        "DIRECT",
        "代理节点",
        "香港节点",
        "台湾节点",
        "狮城节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Microsoft.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "BiliBili",
      type: "select",
      proxies: [
        "DIRECT",
        "台湾节点",
        "香港节点",
        "代理节点",
        "狮城节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps/BiliBili.png",
      hidden: true,
    },
    {
      ...groupBaseOption,
      name: "Bilibili-空降助手",
      type: "select",
      proxies: [
        "代理节点",
        "DIRECT",
        "狮城节点",
        "香港节点",
        "台湾节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps/Shortcuts_03.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "PayPal",
      type: "select",
      proxies: [
        "DIRECT",
        "代理节点",
        "香港节点",
        "狮城节点",
        "台湾节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/PayPal.png",
      hidden: false,
    },
    {
      ...groupBaseOption,
      name: "Emby",
      type: "select",
      proxies: [
        "DIRECT",
        "代理节点",
        "香港节点",
        "台湾节点",
        "狮城节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Emby.png",
      hidden: true,
    },
    {
      ...groupBaseOption,
      name: "China",
      type: "select",
      url: directLatencyTestUrl,
      proxies: [
        "DIRECT",
        "代理节点",
        "香港节点",
        "台湾节点",
        "狮城节点",
        "日本节点",
        "美国节点",
      ],
      "include-all": true,
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/China.png",
      hidden: true,
    },
    {
      ...autoRegionBase,
      name: "香港节点",
      filter: "(?i)🇭🇰|香港|(\\b(HK|Hong)\\b)",
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Hong_Kong.png",
    },
    {
      ...autoRegionBase,
      name: "日本节点",
      filter: "(?i)🇯🇵|日本|东京|(\\b(JP|Japan)\\b)",
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Japan.png",
    },
    {
      ...autoRegionBase,
      name: "狮城节点",
      filter: "(?i)🇸🇬|新加坡|狮|(\\b(SG|Singapore)\\b)",
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/Singapore.png",
    },
    {
      ...autoRegionBase,
      name: "美国节点",
      filter: "(?i)🇺🇸|美国|洛杉矶|圣何塞|(\\b(US|United States)\\b)",
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/United_States.png",
    },
    {
      ...autoRegionBase,
      name: "台湾节点",
      filter: "(?i)🇨🇳|🇹🇼|台湾|(\\b(TW|Tai|Taiwan)\\b)",
      icon: "https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/China.png",
    },
    {
      ...groupBaseOption,
      name: "AdBlock",
      type: "select",
      proxies: ["REJECT", "REJECT-DROP", "DIRECT"],
      icon: "https://raw.githubusercontent.com/fmz200/wool_scripts/main/icons/apps/AdblockPlus.png",
      hidden: false,
    },
  ];
}

/**
 * 规则集配置（将 Egern YAML 规则集对应替换为 Repcz 同源 Mihomo `.list` 与 MetaCubeX classical `.list`）
 */
function buildRuleProviders() {
  const commonRuleOption = {
    type: "http",
    behavior: "classical",
    format: "text",
    interval: 86400,
  };

  const repczBase = "https://raw.githubusercontent.com/Repcz/Tool/X/mihomo/Rules";
  const metaGeositeBase =
    "https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/meta/geo/geosite/classical";

  return {
    Lan: {
      ...commonRuleOption,
      url: `${repczBase}/Lan.list`,
      path: "./ruleset/Repcz/Lan.list",
    },
    Ads_AWAvenue: {
      ...commonRuleOption,
      url: `${repczBase}/Ads_AWAvenue.list`,
      path: "./ruleset/Repcz/Ads_AWAvenue.list",
    },
    AI: {
      ...commonRuleOption,
      url: `${metaGeositeBase}/category-ai-!cn.list`,
      path: "./ruleset/MetaCubeX/category-ai-!cn.list",
    },
    YouTube: {
      ...commonRuleOption,
      url: `${repczBase}/YouTube.list`,
      path: "./ruleset/Repcz/YouTube.list",
    },
    Discord: {
      ...commonRuleOption,
      url: `${metaGeositeBase}/discord.list`,
      path: "./ruleset/MetaCubeX/discord.list",
    },
    Google: {
      ...commonRuleOption,
      url: `${repczBase}/Google.list`,
      path: "./ruleset/Repcz/Google.list",
    },
    Telegram: {
      ...commonRuleOption,
      url: `${repczBase}/Telegram.list`,
      path: "./ruleset/Repcz/Telegram.list",
    },
    Twitter: {
      ...commonRuleOption,
      url: `${repczBase}/Twitter.list`,
      path: "./ruleset/Repcz/Twitter.list",
    },
    WhatsApp: {
      ...commonRuleOption,
      url: `${metaGeositeBase}/whatsapp.list`,
      path: "./ruleset/MetaCubeX/whatsapp.list",
    },
    TikTok: {
      ...commonRuleOption,
      url: `${repczBase}/TikTok.list`,
      path: "./ruleset/Repcz/TikTok.list",
    },
    Spotify: {
      ...commonRuleOption,
      url: `${repczBase}/Spotify.list`,
      path: "./ruleset/Repcz/Spotify.list",
    },
    Emby: {
      ...commonRuleOption,
      url: `${repczBase}/Emby.list`,
      path: "./ruleset/Repcz/Emby.list",
    },
    Github: {
      ...commonRuleOption,
      url: `${repczBase}/Github.list`,
      path: "./ruleset/Repcz/Github.list",
    },
    Binance: {
      ...commonRuleOption,
      url: `${metaGeositeBase}/binance.list`,
      path: "./ruleset/MetaCubeX/binance.list",
    },
    PayPal: {
      ...commonRuleOption,
      url: `${repczBase}/PayPal.list`,
      path: "./ruleset/Repcz/PayPal.list",
    },
    Apple: {
      ...commonRuleOption,
      url: `${repczBase}/Apple.list`,
      path: "./ruleset/Repcz/Apple.list",
    },
    Microsoft: {
      ...commonRuleOption,
      url: `${repczBase}/Microsoft.list`,
      path: "./ruleset/Repcz/Microsoft.list",
    },
    Bilibili: {
      ...commonRuleOption,
      url: `${repczBase}/Bilibili.list`,
      path: "./ruleset/Repcz/Bilibili.list",
    },
    ChinaDomain: {
      ...commonRuleOption,
      url: `${repczBase}/ChinaDomain.list`,
      path: "./ruleset/Repcz/ChinaDomain.list",
    },
  };
}

/**
 * 分流规则（完整保持 Egern `rules` 顺序与逻辑组合规则）
 */
function buildRules() {
  const rules = [
    // Lan.list 内含 IP-CIDR 且未自带 no-resolve，附加 no-resolve 避免在首条规则对所有域名提前触发 DNS 解析
    "RULE-SET,Lan,DIRECT,no-resolve",
  ];

  if (blockQuic) {
    // 屏蔽公网 UDP 443（QUIC/HTTP3），强制回退到更稳定的 TCP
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

    // 抖音 / 字节国内直连
    "DOMAIN,dig.bdurl.net,DIRECT",
    "DOMAIN,open.snssdk.com,DIRECT",
    "AND,((DOMAIN-KEYWORD,tnc),(OR,((DOMAIN-SUFFIX,bytedance.com),(DOMAIN-SUFFIX,bytedance.net),(DOMAIN-SUFFIX,snssdk.com),(DOMAIN-SUFFIX,zijieapi.com),(DOMAIN-SUFFIX,toutiaoapi.com)))),DIRECT",

    // 广告拦截（AWAvenue）
    "RULE-SET,Ads_AWAvenue,AdBlock",

    // 字节国内共享域名兜底直连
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
    "DOMAIN,bsb.prts.cc,Bilibili-空降助手",
    "DOMAIN,bsbsb.top,Bilibili-空降助手",
    "RULE-SET,Bilibili,BiliBili",

    // 国内域名与 CN IP（对应 Egern `geoip CN` 且 `no_resolve: false`）
    "RULE-SET,ChinaDomain,China",
    "GEOIP,CN,China",

    // 兜底分流
    "MATCH,兜底分流"
  );

  return rules;
}

// 程序入口
function main(config) {
  const proxyCount = Array.isArray(config?.proxies) ? config.proxies.length : 0;
  const proxyProviderCount =
    config?.["proxy-providers"] !== null &&
    typeof config?.["proxy-providers"] === "object"
      ? Object.keys(config["proxy-providers"]).length
      : 0;

  if (proxyCount === 0 && proxyProviderCount === 0) {
    throw new Error("配置文件中未找到任何代理");
  }

  // 基础网络配置
  config["allow-lan"] = true;
  config["bind-address"] = "*";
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

  // 使用 Loyalsoldier Country.mmdb / GeoLite2-ASN.mmdb（对应 Egern `geoip_db_url` & `asn_db_url`）
  config["geodata-mode"] = false;
  config["geo-auto-update"] = true;
  config["geo-update-interval"] = 24;
  config["geox-url"] = {
    mmdb: "https://raw.githubusercontent.com/Loyalsoldier/geoip/release/Country.mmdb",
    asn: "https://raw.githubusercontent.com/Loyalsoldier/geoip/release/GeoLite2-ASN.mmdb",
  };

  // Hosts 与 DNS 覆写
  config["hosts"] = buildHostsConfig();
  config["dns"] = buildDnsConfig(enable);

  // 域名嗅探
  config["sniffer"] = {
    enable: true,
    "force-dns-mapping": true,
    "parse-pure-ip": true,
    "override-destination": false,
    sniff: {
      TLS: {
        ports: [443, 8443],
      },
      HTTP: {
        ports: [80, "8080-8880"],
      },
      QUIC: {
        ports: [443, 8443],
      },
    },
    "force-domain": [],
    "skip-domain": ["Mijia Cloud", "+.oray.com"],
  };

  // NTP 时间校对（不回写系统时间）
  config["ntp"] = {
    enable: true,
    "write-to-system": false,
    server: "cn.ntp.org.cn",
  };

  // 总开关关闭时不覆写策略组与规则
  if (!enable) {
    return config;
  }

  // 覆写策略组、规则集与分流规则（保留订阅原有的 proxies 与 proxy-providers）
  config["proxy-groups"] = buildProxyGroups();
  config["rule-providers"] = buildRuleProviders();
  config["rules"] = buildRules();

  return config;
}
