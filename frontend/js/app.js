const apiRoot = `${window.SUPABASE_CONFIG.url}/rest/v1`;
const feed = document.querySelector("#feed");
const statusText = document.querySelector("#connection-status");
const statusDot = document.querySelector(".status-dot");
const searchInput = document.querySelector("#search-input");
const viewTitles = {
  posts: ["PUBLIC TIMELINE", "微博广场"],
  profiles: ["COMMUNITY", "认识大家"],
  comments: ["CONVERSATION", "最新评论"]
};

let records = { profiles: [], posts: [], comments: [] };
let activeView = "posts";

async function fetchRows(path) {
  const response = await fetch(`${apiRoot}/${path}`, {
    headers: {
      apikey: window.SUPABASE_CONFIG.publishableKey,
      Authorization: `Bearer ${window.SUPABASE_CONFIG.publishableKey}`
    }
  });

  if (!response.ok) {
    throw new Error(`REST 请求失败（HTTP ${response.status}）`);
  }

  return response.json();
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function makeAvatar(name) {
  return makeElement("span", "avatar", name.slice(0, 1));
}

function makeAuthor(name, username) {
  const author = makeElement("div", "item-author");
  author.append(makeElement("strong", "", name));
  author.append(makeElement("span", "", `@${username}`));
  return author;
}

function makeTimestamp(value) {
  const time = makeElement("time", "item-time");
  time.dateTime = value;
  time.textContent = new Date(value).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
  return time;
}

function makeItem(className, name, username, timestamp) {
  const item = makeElement("article", `feed-item ${className}`);
  const top = makeElement("div", "item-topline");
  top.append(makeAvatar(name), makeAuthor(name, username));
  if (timestamp) top.append(makeTimestamp(timestamp));
  item.append(top);
  return item;
}

function makePost(post, profilesById) {
  const profile = profilesById.get(post.user_id);
  const item = makeItem("post-item", profile?.display_name || "微博用户", profile?.username || "anonymous", post.created_at);
  item.append(makeElement("p", "post-content", post.content));

  const meta = makeElement("div", "item-meta");
  const likes = makeElement("span");
  likes.append(makeElement("strong", "", String(post.likes_count)), document.createTextNode(" 次赞"));
  const comments = makeElement("span");
  comments.append(makeElement("strong", "", String(post.comments_count)), document.createTextNode(" 条评论"));
  meta.append(likes, comments);
  item.append(meta);
  return item;
}

function makeProfile(profile) {
  const item = makeItem("profile-item", profile.display_name, profile.username, profile.created_at);
  item.append(makeElement("p", "profile-bio", profile.bio || "还没有填写个人介绍。"));
  return item;
}

function makeComment(comment, profilesById, postsById) {
  const profile = profilesById.get(comment.user_id);
  const item = makeItem("comment-item", profile?.display_name || "微博用户", profile?.username || "anonymous", comment.created_at);
  item.append(makeElement("p", "comment-quote", comment.content));
  const post = postsById.get(comment.post_id);
  if (post) item.append(makeElement("p", "comment-context", `评论了：${post.content}`));
  return item;
}

function currentRows() {
  const profilesById = new Map(records.profiles.map((profile) => [profile.id, profile]));
  const postsById = new Map(records.posts.map((post) => [post.id, post]));
  const query = searchInput.value.trim().toLocaleLowerCase();

  if (activeView === "profiles") {
    return records.profiles
      .filter((profile) => `${profile.display_name} ${profile.username} ${profile.bio}`.toLocaleLowerCase().includes(query))
      .map(makeProfile);
  }
  if (activeView === "comments") {
    return records.comments
      .filter((comment) => `${comment.content} ${profilesById.get(comment.user_id)?.display_name || ""}`.toLocaleLowerCase().includes(query))
      .map((comment) => makeComment(comment, profilesById, postsById));
  }
  return records.posts
    .filter((post) => `${post.content} ${profilesById.get(post.user_id)?.display_name || ""}`.toLocaleLowerCase().includes(query))
    .map((post) => makePost(post, profilesById));
}

function render() {
  const [kicker, title] = viewTitles[activeView];
  document.querySelector("#section-kicker").textContent = kicker;
  document.querySelector("#section-title").textContent = title;

  const items = currentRows();
  if (items.length === 0) {
    const message = searchInput.value.trim() ? "没有找到匹配的内容。" : "这里暂时还没有内容。";
    feed.replaceChildren(makeElement("p", "empty-state", message));
    return;
  }
  feed.replaceChildren(...items);
}

function setConnectionStatus(message, state) {
  statusText.textContent = message;
  statusDot.classList.toggle("is-online", state === "online");
  statusDot.classList.toggle("is-offline", state === "offline");
}

async function loadData() {
  feed.setAttribute("aria-busy", "true");
  setConnectionStatus("正在连接微博数据库", "loading");
  try {
    const [profiles, posts, comments] = await Promise.all([
      fetchRows("profiles?select=id,username,display_name,bio,created_at&order=display_name.asc"),
      fetchRows("posts?select=id,user_id,content,likes_count,comments_count,created_at&order=created_at.desc"),
      fetchRows("comments?select=id,post_id,user_id,content,created_at&order=created_at.desc")
    ]);
    records = { profiles, posts, comments };
    document.querySelector("#profiles-count").textContent = String(profiles.length);
    document.querySelector("#posts-count").textContent = String(posts.length);
    document.querySelector("#comments-count").textContent = String(comments.length);
    document.querySelector("#rail-posts").textContent = String(posts.length).padStart(2, "0");
    document.querySelector("#rail-people").textContent = String(profiles.length).padStart(2, "0");
    setConnectionStatus("已连接 · 匿名只读", "online");
    render();
  } catch (error) {
    setConnectionStatus("连接失败", "offline");
    feed.replaceChildren(makeElement("p", "empty-state error-state", `${error.message}。检查网络、REST 地址或公开 key 后重新加载。`));
  } finally {
    feed.setAttribute("aria-busy", "false");
  }
}

document.querySelector(".view-tabs").addEventListener("click", (event) => {
  const button = event.target.closest("[data-view]");
  if (!button) return;
  activeView = button.dataset.view;
  document.querySelectorAll(".view-tab").forEach((tab) => {
    const selected = tab === button;
    tab.classList.toggle("is-active", selected);
    if (selected) tab.setAttribute("aria-current", "page");
    else tab.removeAttribute("aria-current");
  });
  render();
});

searchInput.addEventListener("input", render);
document.querySelector("#refresh-button").addEventListener("click", loadData);
loadData();