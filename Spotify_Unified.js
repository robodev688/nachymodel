/*
 * Spotify Unified Protobuf Patcher v3 for Egern (iOS 17 - iOS 27+, Spotify 8.x / 9.1 / 9.2+)
 *
 * Endpoints supported (lossless wire-format patcher, preserves all unknown protobuf fields):
 *   1. /bootstrap/v1/bootstrap                   (BootstrapMessage, Spotify <= 9.1)
 *   2. /user-customization-service/v1/customize  (CustomizeMessage, Spotify <= 9.1)
 *   3. /nebula/v1/configuration/attributes       (AccountAttributesResponse, Spotify 9.2+)
 *   4. /remote-config-resolver/v3/configuration  (ResolveResponse, Spotify 9.2+)
 *
 * Zero Web Fetch / TextEncoder / Buffer dependencies — safe in strict Egern JavaScriptCore.
 */
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // 1. Defensive Runtime & Argument Helpers
  // ---------------------------------------------------------------------------
  function log(msg) {
    if (typeof console !== "undefined" && console.log) {
      console.log("[Spotify_Unified] " + msg);
    }
  }

  function getStatus(resp) {
    if (!resp) return 0;
    if (typeof resp.status === "number") return resp.status;
    if (typeof resp.statusCode === "number") return resp.statusCode;
    return 200;
  }

  function toUint8Array(body) {
    if (!body) return null;
    if (body instanceof Uint8Array) return body;
    if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView(body)) {
      return new Uint8Array(body.buffer, body.byteOffset, body.byteLength);
    }
    var tag = Object.prototype.toString.call(body);
    if (tag === "[object Uint8Array]") {
      return new Uint8Array(body.buffer, body.byteOffset || 0, body.byteLength);
    }
    if (
      tag === "[object ArrayBuffer]" ||
      (typeof body.byteLength === "number" && body.buffer === undefined)
    ) {
      return new Uint8Array(body);
    }
    if (Array.isArray(body)) return new Uint8Array(body);
    return null;
  }

  function toBool(val, fallback) {
    if (typeof val === "boolean") return val;
    if (typeof val === "number") return val !== 0;
    if (typeof val === "string") {
      var s = val.trim().toLowerCase();
      if (s === "true" || s === "1" || s === "yes" || s === "on") return true;
      if (s === "false" || s === "0" || s === "no" || s === "off") return false;
    }
    return fallback;
  }

  function parseOptions(rawArg) {
    var opts = { tab: true, useractivity: true };
    if (rawArg == null) return opts;

    if (typeof rawArg === "object") {
      opts.tab = toBool(
        rawArg.tab !== undefined ? rawArg.tab : rawArg["精简底栏"],
        opts.tab
      );
      opts.useractivity = toBool(
        rawArg.useractivity !== undefined ? rawArg.useractivity : rawArg["接力功能"],
        opts.useractivity
      );
      return opts;
    }

    if (typeof rawArg === "string") {
      var trimmed = rawArg.trim();
      if (!trimmed) return opts;

      try {
        var parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") {
          return parseOptions(parsed);
        }
      } catch (_) {}

      if (trimmed.indexOf("=") !== -1) {
        var parts = trimmed.split(/[&,]/);
        for (var i = 0; i < parts.length; i++) {
          var kv = parts[i].split("=");
          if (kv.length >= 2) {
            var k = kv[0].trim().replace(/^["']|["']$/g, "");
            var v = kv.slice(1).join("=").trim().replace(/^["']|["']$/g, "");
            if (k === "tab" || k === "精简底栏") opts.tab = toBool(v, opts.tab);
            if (k === "useractivity" || k === "接力功能") {
              opts.useractivity = toBool(v, opts.useractivity);
            }
          }
        }
        return opts;
      }

      var m = trimmed.match(/^\{\s*(true|false)\s*,\s*(true|false)\s*\}$/i);
      if (m) {
        opts.tab = toBool(m[1], opts.tab);
        opts.useractivity = toBool(m[2], opts.useractivity);
      }
    }
    return opts;
  }

  // ---------------------------------------------------------------------------
  // 2. Pure ES5/ES6 UTF-8 Codec
  // ---------------------------------------------------------------------------
  function encodeUtf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var code = str.charCodeAt(i);
      if (code < 0x80) {
        out.push(code);
      } else if (code < 0x800) {
        out.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
        var next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          var cp = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
          out.push(
            0xf0 | (cp >> 18),
            0x80 | ((cp >> 12) & 0x3f),
            0x80 | ((cp >> 6) & 0x3f),
            0x80 | (cp & 0x3f)
          );
          i++;
          continue;
        }
        out.push(0xef, 0xbf, 0xbd);
      } else {
        out.push(
          0xe0 | (code >> 12),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      }
    }
    return new Uint8Array(out);
  }

  function decodeUtf8(bytes) {
    var out = "";
    var i = 0;
    var len = bytes.length;
    while (i < len) {
      var c = bytes[i++];
      if (c < 0x80) {
        out += String.fromCharCode(c);
      } else if ((c & 0xe0) === 0xc0 && i < len) {
        out += String.fromCharCode(((c & 0x1f) << 6) | (bytes[i++] & 0x3f));
      } else if ((c & 0xf0) === 0xe0 && i + 1 < len) {
        out += String.fromCharCode(
          ((c & 0x0f) << 12) | ((bytes[i++] & 0x3f) << 6) | (bytes[i++] & 0x3f)
        );
      } else if ((c & 0xf8) === 0xf0 && i + 2 < len) {
        var cp =
          ((c & 0x07) << 18) |
          ((bytes[i++] & 0x3f) << 12) |
          ((bytes[i++] & 0x3f) << 6) |
          (bytes[i++] & 0x3f);
        cp -= 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      } else {
        out += "\ufffd";
      }
    }
    return out;
  }

  // ---------------------------------------------------------------------------
  // 3. Lossless Protobuf Wire-Format Reader / Writer
  // ---------------------------------------------------------------------------
  function readVarint32(buf, pos, end) {
    var val = 0;
    var shift = 0;
    while (pos < end) {
      var b = buf[pos++];
      if (shift < 28) val |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) return { value: val >>> 0, pos: pos };
      shift += 7;
      if (shift > 63) throw new Error("Varint overflow");
    }
    throw new Error("Truncated varint");
  }

  function skipVarint(buf, pos, end) {
    var count = 0;
    while (pos < end) {
      var b = buf[pos++];
      if ((b & 0x80) === 0) return pos;
      if (++count > 10) throw new Error("Varint too long");
    }
    throw new Error("Truncated varint");
  }

  function parseFields(buf) {
    var fields = [];
    var pos = 0;
    var end = buf.length;
    while (pos < end) {
      var start = pos;
      var tagRes = readVarint32(buf, pos, end);
      var tag = tagRes.value;
      pos = tagRes.pos;
      var fieldNo = tag >>> 3;
      var wireType = tag & 7;
      if (fieldNo === 0) throw new Error("Invalid protobuf field number 0");

      if (wireType === 0) {
        pos = skipVarint(buf, pos, end);
        fields.push({ fieldNo: fieldNo, wireType: 0, raw: buf.subarray(start, pos) });
      } else if (wireType === 1) {
        if (pos + 8 > end) throw new Error("Truncated 64-bit field");
        pos += 8;
        fields.push({ fieldNo: fieldNo, wireType: 1, raw: buf.subarray(start, pos) });
      } else if (wireType === 2) {
        var lenRes = readVarint32(buf, pos, end);
        var len = lenRes.value;
        pos = lenRes.pos;
        if (pos + len > end) throw new Error("Truncated length-delimited field");
        var data = buf.subarray(pos, pos + len);
        pos += len;
        fields.push({
          fieldNo: fieldNo,
          wireType: 2,
          data: data,
          raw: buf.subarray(start, pos),
        });
      } else if (wireType === 5) {
        if (pos + 4 > end) throw new Error("Truncated 32-bit field");
        pos += 4;
        fields.push({ fieldNo: fieldNo, wireType: 5, raw: buf.subarray(start, pos) });
      } else {
        throw new Error("Unsupported protobuf wire type: " + wireType);
      }
    }
    return fields;
  }

  function encodeVarint(val) {
    var v = val >>> 0;
    var out = [];
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(v);
    return new Uint8Array(out);
  }

  function concatChunks(chunks) {
    var total = 0;
    for (var i = 0; i < chunks.length; i++) total += chunks[i].length;
    var out = new Uint8Array(total);
    var offset = 0;
    for (var j = 0; j < chunks.length; j++) {
      out.set(chunks[j], offset);
      offset += chunks[j].length;
    }
    return out;
  }

  function makeLenField(fieldNo, payload) {
    return concatChunks([
      encodeVarint((fieldNo << 3) | 2),
      encodeVarint(payload.length),
      payload,
    ]);
  }

  function makeVarintField(fieldNo, intVal) {
    return concatChunks([encodeVarint((fieldNo << 3) | 0), encodeVarint(intVal)]);
  }

  function makeStringField(fieldNo, str) {
    return makeLenField(fieldNo, encodeUtf8(str));
  }

  function transformMessage(buf, handler) {
    var fields = parseFields(buf);
    var chunks = [];
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var res = handler(f);
      if (res === null) continue;
      else if (res === undefined) chunks.push(f.raw);
      else if (res instanceof Uint8Array) chunks.push(res);
    }
    return concatChunks(chunks);
  }

  // ---------------------------------------------------------------------------
  // 4. Spotify 8.x / 9.1 / 9.2+ AccountAttributes Patch
  // ---------------------------------------------------------------------------
  var REMOVE_ATTR_KEYS = {
    "payment-state": 1,
    "last-premium-activation-date": 1,
    "on-demand-trial": 1,
    "on-demand-trial-in-progress": 1,
    "smart-shuffle": 1,
    "at-signal": 1,
    "feature-set-id-masked": 1,
    "strider-key": 1,
    "is-eligible-for-trial": 1,
    "is-eligible-for-upsell": 1,
    "upsell-state": 1,
    "ad-session-persistence": 1,
    "ad-formats-preroll-video": 1,
    "is-premium-eligible": 1,
  };

  function shouldRemoveAttrKey(key) {
    if (Object.prototype.hasOwnProperty.call(REMOVE_ATTR_KEYS, key)) return true;
    return /^is-premium-eligible-v\d+$/.test(key);
  }

  function buildAccountAttributesPatch() {
    var expiry = new Date();
    expiry.setFullYear(expiry.getFullYear() + 1);
    var expiryIso = expiry.toISOString().split(".")[0] + "Z";

    return {
      // Core Premium identity (8.x, 9.1, and 9.2+)
      type: { s: "premium" },
      product: { s: "premium" },
      name: { s: "Spotify Premium" },
      catalogue: { s: "premium" },
      "player-license": { s: "premium" },
      "player-license-v2": { s: "premium" },
      "financial-product": { s: "pr:premium,tc:0" },
      "payments-initial-campaign": { s: "default" },
      "subscription-enddate": { s: expiryIso },
      "product-expiry": { s: expiryIso },
      "is-eligible-premium-unboxing": { b: true },

      // Ads & ad targeting disabled (9.2+ C++ core & ObjC readers)
      ads: { b: false },
      "audio-ad-frequency": { s: "0" },
      "video-ad-frequency": { s: "0" },
      "ad-formats": { s: "" },
      "ab-ad-player-targeting": { s: "0" },
      "allow-advertising-id-transmission": { b: false },
      "restrict-advertising-id-transmission": { b: true },

      // On-demand playback, scrubbing/seeking & unrestricted controls
      "on-demand": { b: true },
      unrestricted: { b: true },
      mobile: { b: true },
      shuffle: { s: "0" },
      "shuffle-mode": { s: "0" },
      "shuffle-eligible": { b: true },
      "pick-and-shuffle": { b: false },
      "shuffle-algorithm": { s: "RANDOM" },
      "streaming-rules": { s: "" },

      // Playback capabilities (note: audio-quality intentionally left unforced)
      "high-bitrate": { b: true },
      "loudness-levels": { s: "1:-5.0,0.0,3.0:-2.0" },
      "enable-crossfade-product-state": { s: "1" },
      "enable-gapless-product-state": { s: "1" },
      libspotify: { b: true },

      // Library / lyrics / social / mixing features
      offline: { b: true },
      "offline-backup": { s: "UNRESTRICTED" },
      "lyrics-offline": { b: true },
      "your-library-tags": { b: true },
      "social-session": { b: true },
      "social-session-free-tier": { b: false },
      "jam-social-session": { s: "EXPANDED" },
      "mixing-tools": { s: "EDIT" },
      can_use_superbird: { b: true },
      "has-audiobooks-subscription": { b: true },

      // Logout prevention (neutralize server forced-logout pushes)
      forced_logout: { s: "" },
      forced_logout_abroad_since: { s: "" },
      force_logout: { s: "" },
      logout_required: { s: "0" },
      session_invalidated: { s: "0" },

      // UCS delivery & legacy flags
      "is-euterpe": { b: true },
      "is-thalia": { b: true },
      "is-pigeon": { b: true },
      "nft-disabled": { s: "1" },
      "com.spotify.madprops.use.ucs.product.state": { b: true },
      "com.spotify.madprops.delivered.by.ucs": { b: true },
    };
  }

  function encodeAccountAttrEntry(key, spec) {
    var valPayload;
    if (spec.b !== undefined) valPayload = makeVarintField(2, spec.b ? 1 : 0);
    else if (spec.s !== undefined) valPayload = makeStringField(4, spec.s);
    else return null;

    var entryPayload = concatChunks([
      makeStringField(1, key),
      makeLenField(2, valPayload),
    ]);
    return makeLenField(1, entryPayload);
  }

  function extractMapEntryKey(entryBytes) {
    var fields = parseFields(entryBytes);
    for (var i = 0; i < fields.length; i++) {
      if (fields[i].fieldNo === 1 && fields[i].wireType === 2) {
        return decodeUtf8(fields[i].data);
      }
    }
    return null;
  }

  function patchAccountAttributesSuccess(buf, stats) {
    var patchMap = buildAccountAttributesPatch();
    var patchedKeys = Object.keys(patchMap);
    var hasOwn = Object.prototype.hasOwnProperty;
    var existingCount = 0;

    var rebuilt = transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 2) {
        existingCount++;
        var key = extractMapEntryKey(f.data);
        if (key !== null && (hasOwn.call(patchMap, key) || shouldRemoveAttrKey(key))) {
          return null;
        }
      }
      return undefined;
    });

    if (stats) stats.attrsFound = existingCount > 0 || rebuilt.length > 0;

    var appended = [rebuilt];
    for (var i = 0; i < patchedKeys.length; i++) {
      var k = patchedKeys[i];
      var encoded = encodeAccountAttrEntry(k, patchMap[k]);
      if (encoded) appended.push(encoded);
    }
    return concatChunks(appended);
  }

  // ---------------------------------------------------------------------------
  // 5. Spotify 9.1 / 9.2+ RemoteConfig (ResolveConfiguration) Patch
  // ---------------------------------------------------------------------------
  var REMOVE_SCOPES = {
    "ios-feature-queue": 1,
    "ios-ad-on-app-open": 1,
    "ios-feature-adonappopen": 1,
    marquee: 1,
    "ios-feature-marquee": 1,
    leavebehindadsbase: 1,
    "ios-feature-leavebehindadsbase": 1,
    "ios-feature-instreamads": 1,
    "ios-adsembedded-embeddedctaelements-impl": 1,
    "ios-adsnowplaying-embeddednpv-impl": 1,
    "ios-adsplatform-elementimpl": 1,
    "ios-system-adssponsoredcontext": 1,
    "ios-feature-adsswift": 1,
    "ios-feature-adsidentitytracking": 1,
  };

  var REMOVE_PROP_NAMES = {
    enable_common_capping: 1,
    enable_pns_common_capping: 1,
    enable_pick_and_shuffle_common_capping: 1,
    enable_pick_and_shuffle_dynamic_cap: 1,
    pick_and_shuffle_timecap: 1,
    enable_free_on_demand_experiment: 1,
    enable_free_on_demand_context_menu_experiment: 1,
    enable_mft_plus_queue: 1,
    enable_mft_plus_extended_queue: 1,
    is_remove_from_queue_enabled_for_mft_plus: 1,
    is_reordering_for_mft_plus_allowed: 1,
    ad_metadata: 1,
    ad_slots: 1,
    should_nova_scroll_use_scrollsita: 1,
  };

  var FORCE_SCOPED_BOOLS = [
    { scope: "core-player", name: "enable_queue_expiration", val: false },
    { scope: "ios-feature-shuffletoggleupsell", name: "is_enabled_pt2", val: false },
    {
      scope: "ios-feature-shuffletoggleupsell",
      name: "linear_upsell_new_style_experiment_enabled",
      val: false,
    },
    {
      scope: "ios-feature-shuffletoggleupsell",
      name: "play_modes_upsell_new_style_experiment_enabled",
      val: false,
    },
    {
      scope: "ios-jam-freeusershuffleupsellsheetpage-impl",
      name: "free_user_shuffle_upsell_sheet_enabled",
      val: false,
    },
    {
      scope: "ios-jam-freeuserskipupsellpage-impl",
      name: "free_user_skip_upsell_sheet_enabled",
      val: false,
    },
    {
      scope: "ios-jam-freehostedjamsupsell-impl",
      name: "free_hosted_jams_upsell_enabled",
      val: false,
    },
    {
      scope: "ios-reinventfree-contextualupsellpremiumpromo-impl",
      name: "is_promo_cta_enabled",
      val: false,
    },
    {
      scope: "ios-reinventfree-contextualupsellpremiumpromo-impl",
      name: "show_time_cap_upsell_with_premium_badge",
      val: false,
    },
    {
      scope: "ios-reinventfree-controllerui-impl",
      name: "enable_video_time_cap_upsell",
      val: false,
    },
    {
      scope: "ios-reinventfree-controllerui-impl",
      name: "enable_video_time_cap_upsell_on_search",
      val: false,
    },
    {
      scope: "ios-reinventfree-timecappivot-impl",
      name: "music_video_upsell_enabled",
      val: false,
    },
    {
      scope: "ios-settings-mediaqualitypageplugin-impl",
      name: "is_gbb_upsell_enabled",
      val: false,
    },
    {
      scope: "ios-settings-mediaqualitypageplugin-impl",
      name: "should_show_pigeon_upsell",
      val: false,
    },
    {
      scope: "ios-system-listeningparties",
      name: "preview_ended_upsell_enabled",
      val: false,
    },
    {
      scope: "ios-nowplaying-scroll-impl",
      name: "unified_leavebehind_npv_scroll_music_enabled",
      val: false,
    },
    {
      scope: "ios-nowplaying-scroll-impl",
      name: "unified_leavebehind_npv_scroll_podcast_enabled",
      val: false,
    },
    {
      scope: "ios-feature-embeddedplaylist",
      name: "use_unified_leavebehind_fetch",
      val: false,
    },
    {
      scope: "ios-feature-adsnowplayingui",
      name: "embedded_npv_video_show_with_canvas",
      val: false,
    },
  ];

  var FORCE_SCOPED_MAP = {};
  for (var fi = 0; fi < FORCE_SCOPED_BOOLS.length; fi++) {
    var item = FORCE_SCOPED_BOOLS[fi];
    FORCE_SCOPED_MAP[item.scope + "." + item.name] = item.val;
  }

  var AD_FLAG_TOKENS = {
    ad: 1,
    ads: 1,
    adsbase: 1,
    adsswift: 1,
    adonappopen: 1,
    instreamads: 1,
    leavebehind: 1,
    leavebehinds: 1,
    leavebehindadsbase: 1,
    marquee: 1,
    upsell: 1,
    upsells: 1,
    sponsored: 1,
    adssponsoredcontext: 1,
    realtimead: 1,
  };

  function isCohortAdOrUpsellFlag(scope, name) {
    var ln = name.toLowerCase();
    if (
      ln.indexOf("disable_") === 0 ||
      ln.indexOf("dismissible") !== -1 ||
      ln.indexOf("skip_button") !== -1
    ) {
      return false;
    }
    var tokens = (scope.toLowerCase() + "." + ln).split(/[^a-z0-9]+/);
    for (var i = 0; i < tokens.length; i++) {
      if (Object.prototype.hasOwnProperty.call(AD_FLAG_TOKENS, tokens[i])) {
        return true;
      }
    }
    return false;
  }

  function readPropertyId(buf) {
    var scope = "";
    var name = "";
    var fields = parseFields(buf);
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (f.fieldNo === 1 && f.wireType === 2) scope = decodeUtf8(f.data);
      else if (f.fieldNo === 2 && f.wireType === 2) name = decodeUtf8(f.data);
    }
    return { scope: scope, name: name };
  }

  function patchBoolWrapper(buf, boolVal) {
    var replaced = false;
    var out = transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 0) {
        replaced = true;
        return makeVarintField(1, boolVal ? 1 : 0);
      }
      return undefined;
    });
    if (!replaced) return concatChunks([out, makeVarintField(1, boolVal ? 1 : 0)]);
    return out;
  }

  function patchEnumWrapper(buf, strVal) {
    var replaced = false;
    var out = transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 2) {
        replaced = true;
        return makeStringField(1, strVal);
      }
      return undefined;
    });
    if (!replaced) return concatChunks([out, makeStringField(1, strVal)]);
    return out;
  }

  function makeAssignedBoolEntry(scope, name, boolVal) {
    var propPayload = concatChunks([makeStringField(1, scope), makeStringField(2, name)]);
    var boolPayload = makeVarintField(1, boolVal ? 1 : 0);
    return makeLenField(
      3,
      concatChunks([makeLenField(1, propPayload), makeLenField(3, boolPayload)])
    );
  }

  function patchAssignedValue(buf, opts, seenForced) {
    var hasOwn = Object.prototype.hasOwnProperty;
    var fields = parseFields(buf);
    var prop = null;
    for (var i = 0; i < fields.length; i++) {
      if (fields[i].fieldNo === 1 && fields[i].wireType === 2) {
        prop = readPropertyId(fields[i].data);
        break;
      }
    }
    if (!prop) return buf;

    var scope = prop.scope;
    var name = prop.name;

    if (hasOwn.call(REMOVE_SCOPES, scope) || hasOwn.call(REMOVE_PROP_NAMES, name)) {
      return null;
    }

    var key = scope + "." + name;
    var targetBool = null;
    var targetEnum = null;

    if (hasOwn.call(FORCE_SCOPED_MAP, key)) {
      seenForced[key] = true;
      targetBool = FORCE_SCOPED_MAP[key];
    } else if (scope === "ios-system-your-plan-sidedrawer") {
      targetBool = false;
    } else if (
      opts.tab &&
      scope === "ios-feature-navigation" &&
      name === "tab_configuration"
    ) {
      targetEnum = "";
    } else if (
      !opts.useractivity &&
      scope === "ios-feature-share" &&
      name === "is_useractivity_sharing_enabled"
    ) {
      targetBool = false;
    } else if (
      name === "enable_playback_timeout_service" ||
      name === "enable_playback_timeout_error_ui" ||
      name === "enable_popups" ||
      name === "enable_popup" ||
      name === "show_popups" ||
      name === "show_popup" ||
      name === "enable_interstitials" ||
      name === "enable_interstitial" ||
      name === "enable_overlays" ||
      name === "enable_overlay" ||
      name === "enable_campaigns" ||
      name === "enable_promotions" ||
      name === "enable_billboard" ||
      name === "enable_billboards"
    ) {
      targetBool = false;
    } else if (name === "playback_timeout_action") {
      targetEnum = "Nothing";
    } else if (
      name === "disable_suggested_tracks_upsell" ||
      name === "show_skip_button_during_skippable_ads" ||
      name === "sponsored_playlist_v2_header_dismissible"
    ) {
      targetBool = true;
    } else if (isCohortAdOrUpsellFlag(scope, name)) {
      targetBool = false;
    }

    if (targetBool === null && targetEnum === null) return buf;

    return transformMessage(buf, function (f) {
      if (targetBool !== null && f.fieldNo === 3 && f.wireType === 2) {
        return makeLenField(3, patchBoolWrapper(f.data, targetBool));
      }
      if (targetEnum !== null && f.fieldNo === 5 && f.wireType === 2) {
        return makeLenField(5, patchEnumWrapper(f.data, targetEnum));
      }
      return undefined;
    });
  }

  function patchConfiguration(buf, opts, stats) {
    var seenForced = {};
    var count = 0;
    var rebuilt = transformMessage(buf, function (f) {
      if (f.fieldNo === 3 && f.wireType === 2) {
        count++;
        var patched = patchAssignedValue(f.data, opts, seenForced);
        if (patched === null) return null;
        return makeLenField(3, patched);
      }
      return undefined;
    });

    if (stats) stats.resolveFound = count > 0 || rebuilt.length > 0;

    var chunks = [rebuilt];
    var hasOwn = Object.prototype.hasOwnProperty;
    for (var i = 0; i < FORCE_SCOPED_BOOLS.length; i++) {
      var item = FORCE_SCOPED_BOOLS[i];
      var key = item.scope + "." + item.name;
      if (!hasOwn.call(seenForced, key)) {
        chunks.push(makeAssignedBoolEntry(item.scope, item.name, item.val));
      }
    }
    return concatChunks(chunks);
  }

  function patchResolveSuccess(buf, opts, stats) {
    return transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 2) {
        return makeLenField(1, patchConfiguration(f.data, opts, stats));
      }
      return undefined;
    });
  }

  function patchUcsResponse(buf, opts, stats) {
    return transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 2) {
        return makeLenField(1, patchResolveSuccess(f.data, opts, stats));
      }
      if (f.fieldNo === 3 && f.wireType === 2) {
        return makeLenField(3, patchAccountAttributesSuccess(f.data, stats));
      }
      return undefined;
    });
  }

  function patchUcsContainer(buf, opts, stats) {
    return transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 2) {
        return makeLenField(1, patchUcsResponse(f.data, opts, stats));
      }
      return undefined;
    });
  }

  function patchBootstrapResponse(buf, opts, stats) {
    // BootstrapResponse.ucsResponseV0 (2) -> success (1) -> customization (1)
    return transformMessage(buf, function (f) {
      if (f.fieldNo === 2 && f.wireType === 2) {
        var wrapped = transformMessage(f.data, function (f2) {
          if (f2.fieldNo === 1 && f2.wireType === 2) {
            var inner = transformMessage(f2.data, function (f3) {
              if (f3.fieldNo === 1 && f3.wireType === 2) {
                return makeLenField(1, patchUcsContainer(f3.data, opts, stats));
              }
              return undefined;
            });
            return makeLenField(1, inner);
          }
          return undefined;
        });
        return makeLenField(2, wrapped);
      }
      return undefined;
    });
  }

  // ---------------------------------------------------------------------------
  // 6. Entry Point (Supports Spotify <= 9.1 AND 9.2+ Endpoints)
  // ---------------------------------------------------------------------------
  try {
    if (typeof $response === "undefined" || typeof $request === "undefined") {
      if (typeof $done === "function") $done({});
      return;
    }

    var url = String($request.url || "");
    var status = getStatus($response);
    if (status !== 200) {
      log("Skip status=" + status + " url=" + url);
      $done({});
      return;
    }

    var bodyBytes = toUint8Array($response.body);
    if (!bodyBytes || bodyBytes.length === 0) {
      log("Skip empty/unsupported body url=" + url);
      $done({});
      return;
    }

    var rawArg = typeof $argument !== "undefined" ? $argument : null;
    var opts = parseOptions(rawArg);
    var stats = { resolveFound: false, attrsFound: false };
    var outBytes = null;
    var kind = "";

    if (/\/user-customization-service\//i.test(url)) {
      kind = "customize";
      outBytes = patchUcsContainer(bodyBytes, opts, stats);
    } else if (/\/bootstrap\//i.test(url)) {
      kind = "bootstrap";
      outBytes = patchBootstrapResponse(bodyBytes, opts, stats);
    } else if (/\/nebula\/v1\/configuration\/attributes/i.test(url)) {
      kind = "nebula-attrs";
      outBytes = patchAccountAttributesSuccess(bodyBytes, stats);
    } else if (/\/remote-config-resolver\/v3\/configuration/i.test(url)) {
      kind = "remote-config";
      outBytes = patchResolveSuccess(bodyBytes, opts, stats);
    } else {
      $done({});
      return;
    }

    log(
      "Patched " +
        kind +
        " in=" +
        bodyBytes.length +
        "B out=" +
        outBytes.length +
        "B attrs=" +
        stats.attrsFound +
        " cfg=" +
        stats.resolveFound +
        " tab=" +
        opts.tab +
        " ua=" +
        opts.useractivity
    );
    $done({ body: outBytes });
  } catch (err) {
    log("Error: " + (err && err.message ? err.message : err));
    if (typeof $done === "function") $done({});
  }
})();
