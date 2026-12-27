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

  ['continue','export','type','native','unchecked','deprecated','self','vector','number','string','boolean','any','nil','thread','userdata','table','function'].forEach(n => PROTECTED.add(n));

  // Confusable alphabet for renamed identifiers
  const CONFUSABLE_FIRST = ['I','O','l','_'];
  const CONFUSABLE_REST = ['I','l','O','0','1','_'];

  function toConfusable(n) {
    // bijective over confusable alphabet
    let s = '';
    let x = n;
    while (x > 0) {
      x--;
      s = CONFUSABLE_REST[x % CONFUSABLE_REST.length] + s;
      x = Math.floor(x / CONFUSABLE_REST.length);
    }
    // ensure first char is valid identifier start
    if (!/^[A-Za-z_]/.test(s.charAt(0))) {
      s = CONFUSABLE_FIRST[0] + s;
    } else if (CONFUSABLE_REST.indexOf(s.charAt(0)) >= 0 && !/[A-Za-z_]/.test(s.charAt(0))) {
      s = '_' + s;
    }
    return s;
  }

  // ---------- Tokenizer (unchanged, proven) ----------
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
        if (src[j]