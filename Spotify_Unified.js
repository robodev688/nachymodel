/*
 * Spotify Unified Protobuf Patcher for Egern (iOS 17 - iOS 27+)
 * Combines 001ProMax (full modern Premium attributes) and Kelee (tab/handoff
 * controls & standard JS runtime compatibility), rewritten with a lossless
 * unknown-field-preserving Protobuf wire patcher and zero Web Fetch / TextEncoder
 * dependencies so it runs reliably in Egern's JavaScriptCore sandbox.
 */
(function () {
  "use strict";

  // ---------------------------------------------------------------------------
  // 1. Defensive Runtime & Argument Helpers (Zero external / Web API deps)
  // ---------------------------------------------------------------------------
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

      // Try standard JSON first
      try {
        var parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") {
          return parseOptions(parsed);
        }
      } catch (_) {}

      // Fallback 1: query-string style "tab=true&useractivity=false"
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

      // Fallback 2: Loon shorthand "{true, false}"
      var m = trimmed.match(/^\{\s*(true|false)\s*,\s*(true|false)\s*\}$/i);
      if (m) {
        opts.tab = toBool(m[1], opts.tab);
        opts.useractivity = toBool(m[2], opts.useractivity);
      }
    }
    return opts;
  }

  // ---------------------------------------------------------------------------
  // 2. Pure ES6 UTF-8 Codec (No TextEncoder / TextDecoder dependency)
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
  //    Preserves ALL unknown fields verbatim across Spotify / iOS versions.
  // ---------------------------------------------------------------------------
  function readVarint32(buf, pos, end) {
    var val = 0;
    var shift = 0;
    while (pos < end) {
      var b = buf[pos++];
      if (shift < 28) {
        val |= (b & 0x7f) << shift;
      }
      if ((b & 0x80) === 0) {
        return { value: val >>> 0, pos: pos };
      }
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
        fields.push({
          fieldNo: fieldNo,
          wireType: 0,
          raw: buf.subarray(start, pos),
        });
      } else if (wireType === 1) {
        if (pos + 8 > end) throw new Error("Truncated 64-bit field");
        pos += 8;
        fields.push({
          fieldNo: fieldNo,
          wireType: 1,
          raw: buf.subarray(start, pos),
        });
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
        fields.push({
          fieldNo: fieldNo,
          wireType: 5,
          raw: buf.subarray(start, pos),
        });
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
    var extra = [];
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      var res = handler(f, extra);
      if (res === null) {
        continue; // explicitly dropped
      } else if (res === undefined) {
        chunks.push(f.raw); // preserved byte-for-byte
      } else if (res instanceof Uint8Array) {
        chunks.push(res);
      }
    }
    for (var j = 0; j < extra.length; j++) {
      chunks.push(extra[j]);
    }
    return concatChunks(chunks);
  }

  // ---------------------------------------------------------------------------
  // 4. Spotify Protobuf Patching Logic (Full 001ProMax + Kelee Feature Union)
  // ---------------------------------------------------------------------------
  function buildAccountAttributesPatch() {
    var expiry = new Date();
    expiry.setMonth(expiry.getMonth() + 1);
    var expiryIso = expiry.toISOString().split(".")[0] + "Z";

    return {
      // Core Premium identity & expiry
      type: { s: "premium" },
      name: { s: "Spotify Premium" },
      catalogue: { s: "premium" },
      "player-license": { s: "premium" },
      "financial-product": { s: "pr:premium,tc:0" },
      "payments-initial-campaign": { s: "prepaid" },
      "subscription-enddate": { s: expiryIso },
      "product-expiry": { s: expiryIso },

      // Ad removal & unrestricted playback
      ads: { b: false },
      "on-demand": { b: true },
      unrestricted: { b: true },
      mobile: { b: true },
      shuffle: { b: false },
      "pick-and-shuffle": { b: false },
      "shuffle-algorithm": { s: "RANDOM" },
      "smart-shuffle": { s: "AVAILABLE" },
      "streaming-rules": { s: "" },

      // Audio & playback capabilities
      "high-bitrate": { b: true },
      "audio-quality": { s: "1" },
      "loudness-levels": { s: "1:-5.0,0.0,3.0:-2.0" },
      libspotify: { b: true },

      // Offline / lyrics / library / social / mixing features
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

      // Feature flags & UCS delivery flags
      "is-euterpe": { b: true },
      "is-thalia": { b: true },
      "is-pigeon": { b: true },
      "nft-disabled": { s: "1" },
      "com.spotify.madprops.use.ucs.product.state": { b: true },
      "com.spotify.madprops.delivered.by.ucs": { b: true },
    };
  }

  function encodeAccountAttrEntry(key, spec) {
    // AccountAttribute: boolValue=2 (varint), longValue=3 (varint), stringValue=4 (string)
    var valPayload;
    if (spec.b !== undefined) {
      valPayload = makeVarintField(2, spec.b ? 1 : 0);
    } else if (spec.s !== undefined) {
      valPayload = makeStringField(4, spec.s);
    } else {
      return null;
    }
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

  function patchAccountAttributesSuccess(buf) {
    var patchMap = buildAccountAttributesPatch();
    var patchedKeys = Object.keys(patchMap);
    var hasOwn = Object.prototype.hasOwnProperty;

    var rebuilt = transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 2) {
        var key = extractMapEntryKey(f.data);
        if (key !== null && hasOwn.call(patchMap, key)) {
          return null; // replace with patched value below
        }
      }
      return undefined;
    });

    var appended = [rebuilt];
    for (var i = 0; i < patchedKeys.length; i++) {
      var k = patchedKeys[i];
      var encoded = encodeAccountAttrEntry(k, patchMap[k]);
      if (encoded) appended.push(encoded);
    }
    return concatChunks(appended);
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
    if (!replaced) {
      return concatChunks([out, makeVarintField(1, boolVal ? 1 : 0)]);
    }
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
    if (!replaced) {
      return concatChunks([out, makeStringField(1, strVal)]);
    }
    return out;
  }

  function patchAssignedValue(buf, opts) {
    var fields = parseFields(buf);
    var prop = null;
    for (var i = 0; i < fields.length; i++) {
      if (fields[i].fieldNo === 1 && fields[i].wireType === 2) {
        prop = readPropertyId(fields[i].data);
        break;
      }
    }
    if (!prop) return buf;

    var hidePlanDrawer = prop.scope === "ios-system-your-plan-sidedrawer";
    var hideCreateTab =
      opts.tab &&
      prop.scope === "ios-feature-navigation" &&
      prop.name === "tab_configuration";
    var disableHandoff =
      !opts.useractivity &&
      prop.scope === "ios-feature-share" &&
      prop.name === "is_useractivity_sharing_enabled";

    if (!hidePlanDrawer && !hideCreateTab && !disableHandoff) {
      return buf;
    }

    return transformMessage(buf, function (f) {
      if ((hidePlanDrawer || disableHandoff) && f.fieldNo === 3 && f.wireType === 2) {
        return makeLenField(3, patchBoolWrapper(f.data, false));
      }
      if (hideCreateTab && f.fieldNo === 5 && f.wireType === 2) {
        return makeLenField(5, patchEnumWrapper(f.data, ""));
      }
      return undefined;
    });
  }

  function patchConfiguration(buf, opts) {
    return transformMessage(buf, function (f) {
      if (f.fieldNo === 3 && f.wireType === 2) {
        return makeLenField(3, patchAssignedValue(f.data, opts));
      }
      return undefined;
    });
  }

  function patchResolveSuccess(buf, opts) {
    return transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 2) {
        return makeLenField(1, patchConfiguration(f.data, opts));
      }
      return undefined;
    });
  }

  function patchUcsResponse(buf, opts, stats) {
    return transformMessage(buf, function (f) {
      if (f.fieldNo === 1 && f.wireType === 2) {
        stats.resolveFound = true;
        return makeLenField(1, patchResolveSuccess(f.data, opts));
      }
      if (f.fieldNo === 3 && f.wireType === 2) {
        stats.attrsFound = true;
        return makeLenField(3, patchAccountAttributesSuccess(f.data));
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

  function log(msg) {
    if (typeof console !== "undefined" && console.log) {
      console.log("[Spotify_Unified] " + msg);
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Entry Point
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
    if (/\/user-customization-service\//i.test(url)) {
      outBytes = patchUcsContainer(bodyBytes, opts, stats);
    } else if (/\/bootstrap\//i.test(url)) {
      outBytes = patchBootstrapResponse(bodyBytes, opts, stats);
    } else {
      $done({});
      return;
    }

    log(
      "Patched " +
        (url.indexOf("/bootstrap/") !== -1 ? "bootstrap" : "customize") +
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
