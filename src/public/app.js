/* 博客后台交互：文章编辑实时预览 + 管理操作（发布/下架/删除/同步） */

async function postJSON(url, body) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return res.json();
}

async function putJSON(url, body) {
  const res = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `请求失败 (${res.status})`);
  }
  return res.json();
}

// ---- 编辑器：实时预览 + 保存 ----
const editor = document.getElementById("post-editor");
if (editor) {
  const preview = document.getElementById("preview");
  const contentEl = editor.querySelector('textarea[name="content"]');

  function updatePreview() {
    if (window.marked && preview) {
      preview.innerHTML = window.marked.parse(contentEl.value || "");
    }
  }
  contentEl.addEventListener("input", updatePreview);
  updatePreview();

  editor.addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = editor.dataset.postId;
    const data = {
      title: editor.querySelector('input[name="title"]').value,
      slug: editor.querySelector('input[name="slug"]').value,
      summary: editor.querySelector('textarea[name="summary"]').value,
      tags: editor.querySelector('input[name="tags"]').value,
      status: editor.querySelector('select[name="status"]').value,
      content: contentEl.value,
    };
    try {
      if (id) {
        await putJSON(`/api/posts/${id}`, data);
      } else {
        await postJSON("/api/posts", data);
      }
      window.location.href = "/admin";
    } catch (err) {
      alert(err.message);
    }
  });
}

// ---- 管理页：发布/下架/删除/同步 ----
const syncBtn = document.getElementById("btn-sync");
if (syncBtn) {
  syncBtn.addEventListener("click", async () => {
    syncBtn.disabled = true;
    syncBtn.textContent = "同步中…";
    try {
      const r = await postJSON("/api/sync", {});
      alert(`同步完成：更新 ${r.synced} 篇，下架 ${r.removed} 篇`);
    } catch (err) {
      alert(err.message);
    } finally {
      syncBtn.disabled = false;
      syncBtn.textContent = "从 Obsidian 同步";
    }
  });
}

document.querySelectorAll("button[data-action]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const id = btn.dataset.id;
    const action = btn.dataset.action;
    if (action === "delete" && !confirm("确定删除这篇文章？")) return;
    try {
      if (action === "publish") {
        await postJSON(`/api/posts/${id}/publish`, { status: btn.dataset.status });
      } else if (action === "delete") {
        await fetch(`/api/posts/${id}`, { method: "DELETE" });
      }
      window.location.reload();
    } catch (err) {
      alert(err.message);
    }
  });
});
