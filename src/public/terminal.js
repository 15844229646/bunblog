/* 终端交互：底部输入行支持命令（help/ls/cat/tags/grep/theme…） */

(function () {
  var input = document.getElementById("term-input");
  if (!input) return;

  var history = [];
  var hi = 0;

  var HELP_TEXT = [
    "可用命令：",
    "  ls                    文章列表（首页）",
    "  cat <标题或slug>       打开文章",
    "  tags                  标签页",
    "  log                   归档（git log 风格）",
    "  grep <关键词>          全文搜索",
    "  rss                   订阅源",
    "  skin <terminal|retro>  切换风格主题",
    "  theme                 切换亮/暗主题",
    "  admin                 进入后台管理",
    "  clear                 清屏（返回首页）",
    "  help                  显示本帮助",
  ].join("\n");

  function setOutput(text) {
    var el = document.getElementById("term-error");
    if (el) {
      el.innerHTML = "";
      el.textContent = text;
      el.style.display = "block";
    }
  }

  function showError(msg) {
    setOutput("> " + msg);
  }

  function openPost(arg) {
    if (!arg) {
      showError("用法: cat <文章标题或slug>。先输入 ls 看列表");
      return;
    }
    fetch("/api/posts.json")
      .then(function (r) { return r.json(); })
      .then(function (posts) {
        var found = null;
        for (var i = 0; i < posts.length; i++) {
          var p = posts[i];
          if (p.slug === arg || p.title === arg || p.slug.indexOf(arg) >= 0 || p.title.indexOf(arg) >= 0) {
            found = p;
            break;
          }
        }
        if (found) {
          window.location.href = "/post/" + encodeURIComponent(found.slug);
        } else {
          showError("cat: " + arg + ": 未找到文章。试试 ls 查看列表，或 grep 搜索");
        }
      })
      .catch(function () {
        showError("cat: 无法获取文章列表，请稍后重试");
      });
  }

  function run(cmd) {
    var c = cmd.trim();
    if (!c) return;
    history.push(c);
    hi = history.length;

    var parts = c.split(/\s+/);
    var head = parts[0].toLowerCase();
    var arg = parts.slice(1).join(" ");

    switch (head) {
      case "help":
      case "?":
      case "man":
        setOutput(HELP_TEXT);
        break;
      case "ls":
      case "list":
      case "home":
      case "index":
        window.location.href = "/";
        break;
      case "cat":
      case "open":
      case "view":
      case "read":
        openPost(arg);
        break;
      case "tags":
      case "tag":
        window.location.href = "/tags";
        break;
      case "log":
      case "archive":
        window.location.href = "/archive";
        break;
      case "grep":
      case "find":
      case "search":
      case "rg":
        window.location.href = "/search?q=" + encodeURIComponent(arg);
        break;
      case "rss":
      case "feed":
        window.location.href = "/feed.xml";
        break;
      case "theme":
      case "dark":
      case "light":
        var btn = document.getElementById("theme-toggle");
        if (btn) btn.click();
        break;
      case "skin":
      case "style":
        if (arg === "terminal" || arg === "retro") {
          document.cookie = "skin=" + arg + ";path=/;max-age=604800";
          window.location.reload();
        } else {
          showError("用法: skin terminal | retro");
        }
        break;
      case "admin":
      case "login":
        window.location.href = "/admin";
        break;
      case "clear":
      case "cls":
      case "reset":
        window.location.href = "/";
        break;
      case "about":
      case "whoami":
        showError("BLOG_TERMINAL v1.0 — Bun + Hono + SQLite，文章来自 Obsidian「发布」文件夹");
        break;
      case "exit":
      case "quit":
      case "logout":
        showError("别走啊，写完这篇再退出 :-)");
        break;
      default:
        showError("command not found: " + c + " — 输入 help 查看可用命令");
    }
  }

  input.addEventListener("keydown", function (e) {
    if (e.key === "Enter") {
      run(input.value);
      input.value = "";
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (hi > 0) {
        hi--;
        input.value = history[hi] || "";
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (hi < history.length - 1) {
        hi++;
        input.value = history[hi] || "";
      } else {
        hi = history.length;
        input.value = "";
      }
    }
  });
})();
