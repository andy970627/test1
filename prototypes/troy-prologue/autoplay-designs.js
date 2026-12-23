// 自動玩可以看的設計清單（12/23，量測串）。feat-autoplay.js 的切換面板和 autoplay.html 清單頁共用這一份。
//   每題：id、name 名稱、see 看什麼（一句）、act 程式玩家演哪一段（見 feat-autoplay.js 的 ACTS）、kind 分類、vers 各版（k 短名、q 網址參數、base＝現在遊戲裡的樣子、note）。
//   need：這一題要哪個功能檔或規則常數才看得到；這一份程式沒有就自動藏起來（各試玩版還在各自的分支）。
//   kind：pick 要你選｜apply 建議直接套用，看一眼就好｜done 已經在遊戲裡，切舊版來比
(function (root) {
  'use strict';
  const F = 'map=final&art=3&gate=hits', Z = (n, more) => F + '&startZone=' + n + (more ? '&' + more : '');
  const GEAR = 'keys=gear&gear=up';
  const DESIGNS = [
    { id: 'full', kind: 'done', name: '整關從頭走', act: 'walk', see: '程式從木馬腹中走到城門，隨時可以接手', vers: [
      { k: '現在的遊戲', q: F, base: 1 }] },
    { id: 'walk', kind: 'pick', name: '平常走路的按法', act: 'walk', need: 'layer', see: '看每一套多久要按一下、走多快；順不順手還是要自己按', vers: [
      { k: '左右腳', q: Z(2, 'keys=left'), base: 1 }, { k: '換檔密一倍', q: Z(2, GEAR), rec: 1 }, { k: '換檔原速', q: Z(2, 'keys=gear') }, { k: '兩指兩條鼓', q: Z(2, 'keys=layer') }] },
    { id: 'chase', kind: 'pick', name: '被追時拍子管什麼', act: 'chase', need: 'layer', see: '開場 2 秒後被追，示範時追兵不會跟丟；看走路有沒有被拍子卡住、低鼓那一下衝多遠', vers: [
      { k: '左右腳', q: Z(2, 'keys=left'), base: 1 }, { k: '丙 小衝才看拍', q: Z(2, GEAR), rec: 1 }, { k: '每步都看拍', q: Z(2, GEAR + '&layerhunt=single') }] },
    { id: 'breathact', kind: 'pick', name: '屏息時也能動', act: 'breathwalk', need: 'T.BREATH_ACT', see: '每隔幾秒屏息一次；看屏息時還走不走、氣掉多快', vers: [
      { k: '停下', q: Z(2, GEAR + '&breathact=0'), base: 1 }, { k: '還能動', q: Z(2, GEAR), rec: 1 }] },
    { id: 'soundviz', kind: 'pick', name: '看得見的聲音與衛兵狀態', act: 'noisy', need: 'soundviz', see: '程式故意踩歪給衛兵聽；看聲音怎麼傳到他那裡、他有多起疑', vers: [
      { k: '沒有', q: Z(5), base: 1 }, { k: '格子＋疑心圈＋記號', q: Z(5, 'sv=bde'), rec: 1 }, { k: '聲線', q: Z(5, 'sv=a') }, { k: '格子傳聲', q: Z(5, 'sv=b') }, { k: '格線靠向衛兵', q: Z(5, 'sv=c') }, { k: '疑心圈', q: Z(5, 'sv=d') }, { k: '最後聲音記號', q: Z(5, 'sv=e') }] },
    { id: 'huntnav', kind: 'pick', name: '追你的衛兵會不會繞路', act: 'cart', need: 'T.HUNT_NAV', see: '程式躲在貨堆後面被追；看他是頂在貨堆上，還是繞過來', vers: [
      { k: '不會繞', q: Z(5), base: 1 }, { k: '會繞 慢一點', q: Z(5, 'nav=soft'), rec: 1 }, { k: '會繞 全速', q: Z(5, 'nav=hunt') }] },
    { id: 'blockguard', kind: 'pick', name: '擋路的衛兵', act: 'walk', need: 'level.guardsOld', see: '衛兵換到必經的路上；看程式要不要停下來等他', vers: [
      { k: '原位 廣場', q: Z(3), base: 1 }, { k: '擋路 廣場', q: Z(3, 'guards=new'), rec: 1 }, { k: '原位 後街', q: Z(6) }, { k: '擋路 後街', q: Z(6, 'guards=new') }] },
    { id: 'contactview', kind: 'pick', name: '撞衛兵前的預警', act: 'bump', need: 'contactview', see: '程式直直走向衛兵；看撞到之前有沒有先看懂，和被抓那一下', vers: [
      { k: '沒有預警', q: Z(3), base: 1 }, { k: '地面扇形', q: Z(3, 'cwarn=1&ccatch=1'), rec: 1 }, { k: '邊緣暖光', q: Z(3, 'cwarn=2&ccatch=2') }, { k: '全部', q: Z(3, 'cwarn=3&ccatch=3') }] },
    { id: 'breathedge', kind: 'pick', name: '屏息時標出衛兵方向', act: 'breath', need: 'breathedge', see: '程式背對衛兵屏息；看畫面邊緣有沒有標出他在哪', vers: [
      { k: '沒有標', q: Z(3), base: 1 }, { k: '有標', q: Z(3, 'breathedge=1'), rec: 1 }] },
    { id: 'chasefov', kind: 'pick', name: '被追時視野拉寬', act: 'chase', see: '被追那一刻畫面往外拉；看緊不緊張、暈不暈', vers: [
      { k: '72 不拉寬', q: Z(2), base: 1 }, { k: '85 度', q: Z(2, 'chasefov=85') }, { k: '88 度', q: Z(2, 'chasefov=88'), rec: 1 }, { k: '90 度', q: Z(2, 'chasefov=90') }] },
    { id: 'solid', kind: 'pick', name: '柱子、火盆會擋路', act: 'post', need: 'solid', see: '程式正對柱子和火盆走；看是穿過去還是被擋住', vers: [
      { k: '穿得過', q: Z(3), base: 1 }, { k: '會擋路', q: Z(3, 'solid=1'), rec: 1 }] },
    { id: 'caught', kind: 'pick', name: '被抓那一刻的聲音', act: 'bump', need: 'C.CAUGHT_MODE', see: '開聲音聽。程式會去撞衛兵被抓，約 3 秒後重來一次', vers: [
      { k: '現行', q: Z(3), base: 1 }, { k: 'A 一把抓住', q: Z(3, 'caughtsnd=grab') }, { k: 'B 鼓聲斷掉', q: Z(3, 'caughtsnd=drumstop') }, { k: 'C 號角傳開', q: Z(3, 'caughtsnd=horn') }] },
    { id: 'shortdrum', kind: 'apply', name: '鼓聲先錄好再播', act: 'walk', need: 'shortdrum', see: '開聲音聽。聽不出差別就能直接套用（用來修畫面停頓）', vers: [
      { k: '現場合成', q: Z(3), base: 1 }, { k: '先錄好', q: Z(3, 'shortdrum=1'), rec: 1 }] },
    { id: 'etipkill', kind: 'apply', name: '背後放倒的 E 鍵', act: 'kill', see: '你已選「平常半透明、最響一擊變亮」；看程式走到衛兵背後那一刻', vers: [
      { k: '一直亮', q: Z(5, 'etipkill=on') }, { k: '最響一擊變亮', q: Z(5, 'etipkill=glow'), rec: 1 }, { k: '只在那一下', q: Z(5, 'etipkill=beat') }] },
    { id: 'ground', kind: 'done', name: '地面腳印、格子、聲圈', act: 'walk', see: '走路留下的腳印、地上的格線，和最響一擊往外散的圈', vers: [
      { k: '有', q: Z(3), base: 1 }, { k: '關掉', q: Z(3, 'ground=0') }] },
    { id: 'alertdir', kind: 'done', name: '起疑方向與兩側紅光', act: 'chase', see: '衛兵起疑、追來時，畫面哪一邊變紅', vers: [
      { k: '有', q: Z(2), base: 1 }, { k: '關掉', q: Z(2, 'alertdir=0') }] },
    { id: 'contact', kind: 'done', name: '撞到衛兵的後果', act: 'bump', see: '程式去撞衛兵；看是被抓、被追，還是沒事', vers: [
      { k: '正面抓 背後追', q: Z(5, 'contact=mix'), base: 1 }, { k: '當場被抓', q: Z(5, 'contact=fail') }, { k: '立刻被追', q: Z(5, 'contact=hunt') }, { k: '沒反應', q: Z(5, 'contact=off') }] },
    { id: 'etip', kind: 'done', name: 'E 鍵貼在物件旁', act: 'walk', see: '木馬暗門、城門門閂旁的 E 鍵', vers: [
      { k: '貼在物件旁', q: Z(7), base: 1 }, { k: '固定在下方', q: Z(7, 'etip=old') }] },
  ];
  /** 這一題在這份程式裡看得到嗎。env：{ feats 功能檔登記表, T 規則常數, C 聲音常數, level 關卡 } */
  function has(d, env) {
    const n = d.need; if (!n) return true;
    const m = /^(T|C|level)\.(.+)$/.exec(n);
    if (!m) return !!(env.feats && env.feats[n]) || (n === 'solid' && !!env.solid);
    return !!(env[m[1]] && m[2] in env[m[1]]);
  }
  const API = { DESIGNS, has };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TroyAutoDesigns = API;
})(typeof window !== 'undefined' ? window : this);
