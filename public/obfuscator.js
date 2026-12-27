/* Self-contained Lua/Luau obfuscator. No external API. */
(function (global) {
  'use strict';

  const KEYWORDS = new Set([
    'and','break','do','else','elseif','end','false','for','function','goto',
    'if','in','local','nil','not','or','repeat','return','then','true','until','while'
  ]);

  const PROTECTED = new Set([
    '_G','_ENV','_VERSION','assert','collectgarbage','dofile','error','getfenv','getmetatable',
    'ipairs','load','loadfile','loadstring','next','pairs','pcall','print','rawequal','rawget',
    'rawlen','rawset','require','select','setfenv','setmetatable','tonumber','tostring','type',
    'unpack','xpcall','coroutine','debug','io','math','os','package','string','table','utf8',
    'bit32','buffer','game','workspace','script','shared','plugin','settings','UserSettings',
    'tick','time','wait','spawn','delay','elapsedTime','warn','typeof','Enum','Instance',
    'Vector3','Vector2','Vector3int16','CFrame','Color3','UDim','UDim2','Rect','Region3',
    'Region3int16','Ray','Faces','Axes','BrickColor','NumberRange','NumberSequence',
    'NumberSequenceKeypoint','ColorSequence','ColorSequenceKeypoint','PhysicalProperties',
    'TweenInfo','Random','DateTime','Font','task'
  ]);

  const PROTECTED_EXTRA = [
    'Position','Size','CFrame','Color','Color3','Transparency','Anchored','CanCollide',
    'Material','BrickColor','Name','Parent','Children','Value','Text','Visible','Enabled',
    'WalkSpeed','JumpPower','Health','MaxHealth','Humanoid','Character','Player','UserId',
    'DisplayName','Team','TeamColor','AccountAge','MembershipType','GetService','FindFirstChild',
    'WaitForChild','Clone','Destroy','Connect','Fire','Invoke','GetChildren','GetDescendants',
    'IsA','FindFirstAncestor','FindFirstAncestorOfClass','GetAttribute','SetAttribute',
    'GetPropertyChangedSignal','Kick','LoadCharacter','GetMouse','GetPlayerFromCharacter',
    'GetPlayers','PlayerAdded','PlayerRemoving','CharacterAdded','CharacterRemoving',
    'Touched','TouchEnded','Changed','Heartbeat','Stepped','RenderStepped','BindToClose',
    'Create','new','insert','remove','sort','concat','len','sub','find','format','gsub',
    'match','gmatch','rep','lower','upper','byte','char','reverse','pack','unpack','floor',
    'ceil','abs','sqrt','random','sin','cos','tan','rad','deg','min','max','huge','pi',
    'concat','move','clear','freeze','clone','keys','values','create','fromHSV','fromRGB',
    'toHSV','Lerp','Inverse','ToWorldSpace','ToObjectSpace','ToWorldPoint','ToObjectPoint',
    'GetPivot','SetPrimaryPartCFrame','PivotTo','GetPrimaryPartCFrame'
  ];
  PROTECTED_EXTRA.forEach(n => PROTECTED.add(n));

  function toBijective(n) {
    let s = '';
    while (n > 0) {
      n--;
      s = String.fromCharCode(97 + (n % 26)) + s;
      n = Math.floor(n / 26);
    }
    return s;
  }

  function tokenize(src) {
    const tokens = [];
    const n = src.length;
    let i = 0;
    let pendingNl = false;
    function push(type, value) { tokens.push({ type, value, nlBefore: pendingNl }); pendingNl = false; }

    while (i < n) {
      const c = src[i];
      if (/\s/.test(c)) { if (c === '\n' || c === '\r') pendingNl = true; i++; continue; }
      if (c === '-' && src[i+1] === '-') {
        if (src[i+2] === '[') {
          const lb = parseLongBracket(src, i+2);
          if (lb) { i = lb.end; continue; }
        }
        while (i < n && src[i] !== '\n') i++;
        continue;
      }
      if (c === '[' && (src[i+1] === '[' || src[i+1] === '=')) {
        const lb = parseLongBracket(src, i);
        if (lb) {
          let content = lb.content;
          if (content.charAt(0) === '\n') content = content.slice(1);
          else if (content.charAt(0) === '\r' && content.charAt(1) === '\n') content = content.slice(2);
          push('string', content);
          i = lb.end;
          continue;
        }
      }
      if (c === '"' || c === "'") {
        const res = parseString(src, i);
        if (res) {
          push('string', res.value);
          i = res.end;
          continue;
        }
      }
      if (/\d/.test(c) || (c === '.' && i+1 < n && /\d/.test(src[i+1]))) {
        let j = i;
        while (j < n && /[0-9a-fA-FxXbBoO._eEpP]/.test(src[j])) j++;
        while (j < n && src[j] === '_') { j++; while (j < n && /[0-9a-fA-FxXbBoO._eEpP]/.test(src[j])) j++; }
        push('number', src.slice(i, j));
        i = j;
        continue;
      }
      if (/[A-Za-z_]/.test(c)) {
        let j = i;
        while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
        push('ident', src.slice(i, j));
        i = j;
        continue;
      }
      const three = src.slice(i, i+3);
      const two = src.slice(i, i+2);
      const THREE = new Set(['...','>>>']);
      const TWO = new Set(['==','~=','<=','>=','<<','>>','//','..','::']);
      if (THREE.has(three)) { push('op', three); i += 3; continue; }
      if (TWO.has(two)) { push('op', two); i += 2; continue; }
      push('op', c);
      i += 1;
      continue;
    }
    return tokens;
  }

  function parseLongBracket(src, i) {
    const n = src.length;
    let j = i + 1;
    let eq = 0;
    while (j < n && src[j] === '=') { eq++; j++; }
    if (j >= n || src[j] !== '[') return null;
    j++;
    const close = ']' + '='.repeat(eq) + ']';
    const idx = src.indexOf(close, j);
    if (idx === -1) {
      return { content: src.slice(j), end: n };
    }
    return { content: src.slice(j, idx), end: idx + close.length };
  }

  function parseString(src, i) {
    const quote = src[i];
    const n = src.length;
    let j = i + 1;
    let value = '';
    while (j < n) {
      const c = src[j];
      if (c === '\\') {
        const e = src[j+1];
        if (/[0-9]/.test(e)) {
          let digits = '';
          let k = j + 1;
          while (k < n && /[0-9]/.test(src[k]) && digits.length < 3) { digits += src[k]; k++; }
          value += String.fromCharCode(parseInt(digits, 10) & 0xff);
          j = k;
          continue;
        }
        if (e === 'x' && /[0-9a-fA-F]/.test(src[j+2])) {
          const hex = src.slice(j+2, j+4);
          value += String.fromCharCode(parseInt(hex, 16));
          j += 4;
          continue;
        }
        if (e === 'u' && src[j+2] === '{') {
          let k = j + 3;
          let hex = '';
          while (k < n && src[k] !== '}') { hex += src[k]; k++; }
          const cp = parseInt(hex, 16);
          value += String.fromCodePoint(cp);
          j = k + 1;
          continue;
        }
        switch (e) {
          case 'n': value += '\n'; break;
          case 't': value += '\t'; break;
          case 'r': value += '\r'; break;
          case 'v': value += '\v'; break;
          case 'a': value += '\x07'; break;
          case 'b': value += '\b'; break;
          case 'f': value += '\f'; break;
          case '\\': value += '\\'; break;
          case '"': value += '"'; break;
          case "'": value += "'"; break;
          case 'z':
            j++;
            while (j < n && /\s/.test(src[j])) j++;
            continue;
          default: value += e; break;
        }
        j += 2;
        continue;
      }
      if (c === quote) {
        return { value, end: j + 1 };
      }
      if (c === '\n') {
        return { value, end: j };
      }
      value += c;
      j++;
    }
    return { value, end: j };
  }

  function utf8Bytes(s) {
    const bytes = [];
    for (let i = 0; i < s.length; i++) {
      let cp = s.codePointAt(i);
      if (cp > 0xffff) i++;
      if (cp < 0x80) bytes.push(cp);
      else if (cp < 0x800) { bytes.push(0xc0 | (cp >> 6)); bytes.push(0x80 | (cp & 0x3f)); }
      else if (cp < 0x10000) { bytes.push(0xe0 | (cp >> 12)); bytes.push(0x80 | ((cp >> 6) & 0x3f)); bytes.push(0x80 | (cp & 0x3f)); }
      else { bytes.push(0xf0 | (cp >> 18)); bytes.push(0x80 | ((cp >> 12) & 0x3f)); bytes.push(0x80 | ((cp >> 6) & 0x3f)); bytes.push(0x80 | (cp & 0x3f)); }
    }
    return bytes;
  }

  function obfuscate(src, opts) {
    opts = opts || {};
    const key = (opts.key != null) ? (opts.key & 0xff) : (Math.floor(Math.random() * 254) + 1);

    const tokens = tokenize(src);

    const renameMap = new Map();
    let nameCounter = 1;
    function newName() {
      while (true) {
        const name = toBijective(nameCounter++);
        if (!KEYWORDS.has(name) && !PROTECTED.has(name)) return name;
      }
    }
    function getRename(name) {
      if (KEYWORDS.has(name) || PROTECTED.has(name)) return name;
      if (!renameMap.has(name)) renameMap.set(name, newName());
      return renameMap.get(name);
    }

    function shouldRename(tokIndex) {
      const tok = tokens[tokIndex];
      if (tok.type !== 'ident') return false;
      const name = tok.value;
      if (KEYWORDS.has(name) || PROTECTED.has(name)) return false;
      let prev = null;
      for (let k = tokIndex - 1; k >= 0; k--) { prev = tokens[k]; break; }
      if (prev && (prev.value === '.' || prev.value === ':')) return false;
      let next = null;
      for (let k = tokIndex + 1; k < tokens.length; k++) { next = tokens[k]; break; }
      if (prev && (prev.value === '{' || prev.value === ',') && next && next.value === '=') return false;
      return true;
    }

    const outParts = [];
    outParts.push('local function __d(s) local r={} for i=1,#s do r[i]=string.char((string.byte(s,i)-' + key + '+256)%256) end return table.concat(r) end');

    function encodeStrLiteral(s) {
      const bytes = utf8Bytes(s);
      let esc = '"';
      for (let b of bytes) {
        const enc = (b + key) % 256;
        esc += '\\' + String(enc).padStart(3, '0');
      }
      esc += '"';
      return '__d(' + esc + ')';
    }

    const codeTokens = [];
    const nlFlags = [];
    for (let idx = 0; idx < tokens.length; idx++) {
      const t = tokens[idx];
      if (t.type === 'string') {
        codeTokens.push(encodeStrLiteral(t.value));
      } else if (t.type === 'ident') {
        if (shouldRename(idx)) {
          codeTokens.push(getRename(t.value));
        } else {
          codeTokens.push(t.value);
        }
      } else {
        codeTokens.push(t.value);
      }
      nlFlags.push(!!t.nlBefore);
    }

    let code = '';
    for (let idx = 0; idx < codeTokens.length; idx++) {
      const cur = codeTokens[idx];
      const prev = idx > 0 ? codeTokens[idx-1] : null;
      if (idx > 0) {
        if (nlFlags[idx]) {
          code += '\n';
        } else if (prev && /^[A-Za-z0-9_]/.test(prev) && /^[A-Za-z0-9_]/.test(cur)) {
          code += ' ';
        }
      }
      code += cur;
    }

    const result = outParts.join('\n') + '\n' + code;
    return { code: result, key };
  }

  global.LuaObfuscator = { obfuscate };
})(typeof window !== 'undefined' ? window : (typeof global !== 'undefined' ? global : this));
