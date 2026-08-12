/* 主题切换：亮/暗双主题（localStorage 记忆，默认跟随系统）+ 风格主题（cookie 持久化，服务端渲染） */
(function () {
  var KEY = "theme";
  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }
  function render() {
    var btn = document.getElementById("theme-toggle");
    if (btn) btn.textContent = isDark() ? "☀️" : "🌙";
  }
  function apply(t) {
    document.documentElement.setAttribute("data-theme", t);
    try { localStorage.setItem(KEY, t); } catch (e) { /* 隐私模式忽略 */ }
    render();
  }
  document.addEventListener("DOMContentLoaded", function () {
    render();
    var btn = document.getElementById("theme-toggle");
    if (btn) {
      btn.addEventListener("click", function () {
        apply(isDark() ? "light" : "dark");
      });
    }

    // 风格主题切换：写 cookie 后刷新（服务端按 cookie 渲染对应壳）
    var sel = document.getElementById("skin-select");
    if (sel) {
      sel.addEventListener("change", function () {
        document.cookie = "skin=" + encodeURIComponent(sel.value) + ";path=/;max-age=604800";
        window.location.reload();
      });
    }

    // 复古主题任务栏时钟
    var clock = document.querySelector(".task-clock");
    if (clock) {
      function tick() {
        var d = new Date();
        var h = String(d.getHours()).padStart(2, "0");
        var m = String(d.getMinutes()).padStart(2, "0");
        clock.textContent = h + ":" + m;
      }
      tick();
      setInterval(tick, 30000);
    }
  });
})();
