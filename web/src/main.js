import { createApp } from "https://unpkg.com/vue@3/dist/vue.esm-browser.prod.js";

const emptyProfile = () => ({
  name: "",
  city: "",
  contact: "",
  bio: "",
  can_teach: "",
  wants_to_learn: "",
  avatar_color: "#4f46e5",
});

const HISTORY_KEY = "localbuddy.swipeHistory";
const PROFILE_KEY = "localbuddy.myProfileId";

createApp({
  data() {
    return {
      profiles: [],
      categories: [],
      activeTab: "search",
      search: {
        q: "",
        can_teach: "",
        wants_to_learn: "",
      },
      viewMode: "cards",
      filtersOpen: false,
      buddyIndex: 0,
      skippedCount: 0,
      matchedProfiles: [],
      swipeHistory: [],
      swipe: {
        active: false,
        startX: 0,
        startY: 0,
        x: 0,
        y: 0,
        animating: "",
      },
      profileForm: emptyProfile(),
      myProfileId: null,
      loading: true,
      error: "",
    };
  },
  computed: {
    initials() {
      return (name) =>
        name
          .split(" ")
          .filter(Boolean)
          .slice(0, 2)
          .map((part) => part[0].toUpperCase())
          .join("");
    },
    exchangeHint() {
      if (!this.search.can_teach && !this.search.wants_to_learn) {
        return "Укажите навык, которому хотите научиться, или навык, который готовы дать взамен.";
      }
      return "Показаны люди, подходящие под выбранный обмен навыками.";
    },
    currentBuddy() {
      return this.feedProfiles[this.buddyIndex] || null;
    },
    nextBuddy() {
      return this.feedProfiles[this.buddyIndex + 1] || null;
    },
    stackPreview() {
      return this.feedProfiles.slice(this.buddyIndex + 1, this.buddyIndex + 3);
    },
    hasMoreBuddies() {
      return this.buddyIndex < this.feedProfiles.length;
    },
    likedHistory() {
      return this.swipeHistory.filter((item) => item.type === "like");
    },
    dislikedHistory() {
      return this.swipeHistory.filter((item) => item.type === "dislike");
    },
    myProfile() {
      if (!this.myProfileId) return null;
      return this.profiles.find((profile) => profile.id === this.myProfileId) || null;
    },
    feedProfiles() {
      return this.myProfileId
        ? this.profiles.filter((profile) => profile.id !== this.myProfileId)
        : this.profiles;
    },
    swipeStyle() {
      const rotate = this.swipe.x / 18;
      return {
        transform: `translate(${this.swipe.x}px, ${this.swipe.y}px) rotate(${rotate}deg)`,
      };
    },
    swipeLabel() {
      if (this.swipe.x > 35) return "LIKE";
      if (this.swipe.x < -35) return "NOPE";
      return "";
    },
  },
  async mounted() {
    this.loadHistory();
    this.loadMyProfileId();
    await this.loadAll();
  },
  methods: {
    async api(path, options = {}) {
      const response = await fetch(path, {
        headers: { "Content-Type": "application/json" },
        ...options,
      });
      if (!response.ok) {
        throw new Error("Ошибка запроса к серверу");
      }
      return response.json();
    },
    async loadAll() {
      this.loading = true;
      this.error = "";
      try {
        const [profiles, categories] = await Promise.all([
          this.api("/api/profiles"),
          this.api("/api/categories"),
        ]);
        this.profiles = profiles;
        this.categories = categories;
        this.resetBuddyDeck();
        this.restoreMatchedProfiles();
        this.syncProfileForm();
      } catch (error) {
        this.error = error.message;
      } finally {
        this.loading = false;
      }
    },
    loadHistory() {
      try {
        this.swipeHistory = JSON.parse(window.localStorage.getItem(HISTORY_KEY) || "[]");
      } catch {
        this.swipeHistory = [];
      }
    },
    saveHistory() {
      try {
        window.localStorage.setItem(HISTORY_KEY, JSON.stringify(this.swipeHistory));
      } catch {
        this.error = "Не удалось сохранить историю в браузере.";
      }
    },
    loadMyProfileId() {
      try {
        const value = window.localStorage.getItem(PROFILE_KEY);
        this.myProfileId = value ? Number(value) : null;
      } catch {
        this.myProfileId = null;
      }
    },
    saveMyProfileId(profileId) {
      this.myProfileId = profileId;
      try {
        window.localStorage.setItem(PROFILE_KEY, String(profileId));
      } catch {
        this.error = "Анкета сохранена, но браузер не дал запомнить ее локально.";
      }
    },
    syncProfileForm() {
      if (!this.myProfile) return;
      this.profileForm = {
        name: this.myProfile.name,
        city: this.myProfile.city,
        contact: this.myProfile.contact,
        bio: this.myProfile.bio,
        can_teach: this.myProfile.can_teach.join(", "),
        wants_to_learn: this.myProfile.wants_to_learn.join(", "),
        avatar_color: this.myProfile.avatar_color,
      };
    },
    restoreMatchedProfiles() {
      this.matchedProfiles = this.likedHistory.map((item) => item.profile);
      this.skippedCount = this.dislikedHistory.length;
    },
    async runSearch() {
      const params = new URLSearchParams();
      Object.entries(this.search).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      this.profiles = await this.api(`/api/search?${params.toString()}`);
      this.resetBuddyDeck();
    },
    async resetSearch() {
      this.search = { q: "", can_teach: "", wants_to_learn: "" };
      this.profiles = await this.api("/api/profiles");
      this.resetBuddyDeck();
    },
    resetBuddyDeck() {
      this.buddyIndex = 0;
      this.restoreMatchedProfiles();
      this.resetSwipe();
    },
    clearHistory() {
      this.swipeHistory = [];
      this.matchedProfiles = [];
      this.skippedCount = 0;
      try {
        window.localStorage.removeItem(HISTORY_KEY);
      } catch {
        this.error = "Не удалось очистить историю в браузере.";
      }
    },
    resetSwipe() {
      this.swipe = {
        active: false,
        startX: 0,
        startY: 0,
        x: 0,
        y: 0,
        animating: "",
      };
    },
    startSwipe(event) {
      if (!this.currentBuddy || this.swipe.animating) return;
      this.swipe.active = true;
      this.swipe.startX = event.clientX;
      this.swipe.startY = event.clientY;
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    startMouseSwipe(event) {
      if (!this.currentBuddy || this.swipe.animating) return;
      this.swipe.active = true;
      this.swipe.startX = event.clientX;
      this.swipe.startY = event.clientY;
      window.addEventListener("mousemove", this.moveSwipe);
      window.addEventListener("mouseup", this.endMouseSwipe, { once: true });
    },
    moveSwipe(event) {
      if (!this.swipe.active || this.swipe.animating) return;
      this.swipe.x = event.clientX - this.swipe.startX;
      this.swipe.y = event.clientY - this.swipe.startY;
    },
    endMouseSwipe() {
      window.removeEventListener("mousemove", this.moveSwipe);
      this.endSwipe();
    },
    endSwipe() {
      if (!this.swipe.active || this.swipe.animating) return;
      const threshold = 110;
      if (this.swipe.x > threshold) {
        this.finishSwipe("like");
        return;
      }
      if (this.swipe.x < -threshold) {
        this.finishSwipe("dislike");
        return;
      }
      this.resetSwipe();
    },
    finishSwipe(type) {
      if (!this.currentBuddy) return;
      const profile = this.currentBuddy;
      const direction = type === "like" ? 1 : -1;
      this.swipe.active = false;
      this.swipe.animating = type;
      this.swipe.x = direction * 520;
      this.swipe.y = Math.min(Math.max(this.swipe.y, -80), 80);

      window.setTimeout(() => {
        this.swipeHistory.unshift({
          id: `${profile.id}-${Date.now()}`,
          type,
          profile,
          created_at: new Date().toLocaleTimeString("ru-RU", {
            hour: "2-digit",
            minute: "2-digit",
          }),
        });
        if (type === "like") {
          this.matchedProfiles.push(profile);
        } else {
          this.skippedCount += 1;
        }
        this.saveHistory();
        this.buddyIndex += 1;
        this.resetSwipe();
      }, 260);
    },
    restartBuddyDeck() {
      this.resetBuddyDeck();
    },
    async saveProfile() {
      if (!this.profileForm.name || !this.profileForm.city || !this.profileForm.contact) {
        this.error = "Заполните имя, город и контакт.";
        return;
      }
      const existingProfile = this.myProfile;
      const profile = await this.api(existingProfile ? `/api/profiles/${existingProfile.id}` : "/api/profiles", {
        method: existingProfile ? "PUT" : "POST",
        body: JSON.stringify(this.profileForm),
      });
      this.saveMyProfileId(profile.id);
      await this.loadAll();
      this.activeTab = "search";
    },
  },
  template: `
    <div class="phone-frame">
      <div class="app-shell">
        <header class="app-header">
          <div>
            <p class="eyebrow">LocalBuddy</p>
            <h1 v-if="activeTab === 'search'">Лента навыков</h1>
            <h1 v-if="activeTab === 'profile'">Анкета</h1>
            <h1 v-if="activeTab === 'history'">История</h1>
          </div>
          <button class="profile-chip" @click="activeTab = 'profile'">ТБ</button>
        </header>

        <main class="app-content">
          <section v-if="activeTab !== 'search' && activeTab !== 'history'" class="mobile-hero">
            <p>Найди buddy для обмена знаниями рядом с собой.</p>
            <div class="stats">
              <span><strong>{{ profiles.length }}</strong> анкет</span>
              <span><strong>{{ categories.length }}</strong> навыков</span>
            </div>
          </section>

          <p v-if="error" class="alert">{{ error }}</p>

          <section v-if="activeTab === 'search'" class="screen">
            <section class="search-sheet">
              <div class="sheet-title">
                <h2>Подбор</h2>
                <button class="ghost" @click="filtersOpen = !filtersOpen">
                  {{ filtersOpen ? "Скрыть" : "Фильтры" }}
                </button>
              </div>
              <div v-if="!filtersOpen" class="filter-summary">
                <span>{{ search.q || "Все люди" }}</span>
                <span>Хочу: {{ search.can_teach || "любой навык" }}</span>
                <span>Даю: {{ search.wants_to_learn || "любой навык" }}</span>
              </div>
              <template v-if="filtersOpen">
                <label>
                  Поиск по ленте
                  <input v-model="search.q" placeholder="Имя, город, навык" @keyup.enter="runSearch" />
                </label>
                <div class="field-grid">
                  <label>
                    Хочу
                    <input v-model="search.can_teach" list="categories" placeholder="Python" @keyup.enter="runSearch" />
                  </label>
                  <label>
                    Даю
                    <input v-model="search.wants_to_learn" list="categories" placeholder="Vue" @keyup.enter="runSearch" />
                  </label>
                </div>
                <div class="actions">
                  <button class="primary" @click="runSearch">Найти</button>
                  <button class="ghost" @click="resetSearch">Сбросить</button>
                </div>
              </template>
          <datalist id="categories">
            <option v-for="category in categories" :key="category" :value="category"></option>
          </datalist>
            </section>

        <section class="buddy-stage">
          <article v-if="!loading && feedProfiles.length === 0" class="empty">Анкеты не найдены.</article>

          <div v-else-if="currentBuddy" class="swipe-deck">
            <article
              v-for="(profile, index) in stackPreview"
              :key="profile.id"
              class="buddy-card stack-card"
              :class="index === 0 ? 'stack-card-one' : 'stack-card-two'"
            >
              <div class="buddy-cover" :style="{ background: profile.avatar_color }">
                <div>
                  <h3>{{ profile.name }}</h3>
                  <p>{{ profile.city }} · {{ profile.contact }}</p>
                </div>
                <div class="buddy-avatar">{{ initials(profile.name) }}</div>
              </div>
              <div class="buddy-content">
                <p class="bio">{{ profile.bio }}</p>
                <div class="skill-block">
                  <span class="skill-title">Может научить</span>
                  <span v-for="skill in profile.can_teach" :key="skill" class="tag teach">{{ skill }}</span>
                </div>
                <div class="skill-block">
                  <span class="skill-title">Хочет изучить</span>
                  <span v-for="skill in profile.wants_to_learn" :key="skill" class="tag learn">{{ skill }}</span>
                </div>
              </div>
            </article>

          <article
            :key="currentBuddy.id"
            class="buddy-card top-card"
            :class="{
              dragging: swipe.active,
              'fly-like': swipe.animating === 'like',
              'fly-dislike': swipe.animating === 'dislike'
            }"
            :style="swipeStyle"
            @pointerdown="startSwipe"
            @pointermove="moveSwipe"
            @pointerup="endSwipe"
            @pointercancel="endSwipe"
            @mousedown="startMouseSwipe"
          >
            <div v-if="swipeLabel" class="swipe-badge" :class="swipeLabel === 'LIKE' ? 'like-badge' : 'nope-badge'">
              {{ swipeLabel }}
            </div>
            <div class="buddy-cover" :style="{ background: currentBuddy.avatar_color }">
              <div>
                <h3>{{ currentBuddy.name }}</h3>
                <p>{{ currentBuddy.city }} · {{ currentBuddy.contact }}</p>
              </div>
              <div class="buddy-avatar">{{ initials(currentBuddy.name) }}</div>
            </div>
            <div class="buddy-content">
              <p class="bio">{{ currentBuddy.bio }}</p>
              <div class="skill-block">
                <span class="skill-title">Может научить</span>
                <span v-for="skill in currentBuddy.can_teach" :key="skill" class="tag teach">{{ skill }}</span>
              </div>
              <div class="skill-block">
                <span class="skill-title">Хочет изучить</span>
                <span v-for="skill in currentBuddy.wants_to_learn" :key="skill" class="tag learn">{{ skill }}</span>
              </div>
            </div>
          </article>
          </div>

          <article v-else class="deck-finished">
            <h3>Анкеты закончились</h3>
            <p>Лайков: {{ likedHistory.length }}. Дизлайков: {{ dislikedHistory.length }}.</p>
            <div v-if="matchedProfiles.length" class="match-list">
              <div v-for="profile in matchedProfiles" :key="profile.id" class="match-item">
                <strong>{{ profile.name }}</strong>
                <span>{{ profile.contact }}</span>
              </div>
            </div>
            <button class="primary" @click="restartBuddyDeck">Смотреть заново</button>
          </article>

          <div class="deck-progress">
            <span>Карточка {{ Math.min(buddyIndex + 1, feedProfiles.length) }} из {{ feedProfiles.length }}</span>
            <span>{{ likedHistory.length }} лайков · {{ dislikedHistory.length }} дизлайков</span>
          </div>
        </section>
          </section>

      <section v-if="activeTab === 'history'" class="screen">
        <section class="history-summary">
          <div>
            <strong>{{ likedHistory.length }}</strong>
            <span>Лайки</span>
          </div>
          <div>
            <strong>{{ dislikedHistory.length }}</strong>
            <span>Дизлайки</span>
          </div>
        </section>
        <button v-if="swipeHistory.length" class="clear-history" @click="clearHistory">Очистить историю</button>

        <section class="cards history-list">
          <article v-if="swipeHistory.length === 0" class="empty">История пока пустая. Свайпни карточку вправо или влево.</article>
          <article v-for="item in swipeHistory" :key="item.id" class="history-card">
            <div class="avatar small" :style="{ background: item.profile.avatar_color }">{{ initials(item.profile.name) }}</div>
            <div>
              <h3>{{ item.profile.name }}</h3>
              <p>{{ item.profile.city }} · {{ item.profile.contact }}</p>
              <span class="history-type" :class="item.type === 'like' ? 'history-like' : 'history-dislike'">
                {{ item.type === "like" ? "Лайк" : "Дизлайк" }} · {{ item.created_at }}
              </span>
            </div>
          </article>
        </section>
      </section>

      <section v-if="activeTab === 'profile'" class="screen">
        <article v-if="myProfile" class="saved-profile">
          <div class="avatar" :style="{ background: myProfile.avatar_color }">{{ initials(myProfile.name) }}</div>
          <div>
            <h3>{{ myProfile.name }}</h3>
            <p>{{ myProfile.city }} · {{ myProfile.contact }}</p>
          </div>
          <div class="skill-row">
            <span v-for="skill in myProfile.can_teach" :key="skill" class="tag teach">{{ skill }}</span>
            <span v-for="skill in myProfile.wants_to_learn" :key="skill" class="tag learn">{{ skill }}</span>
          </div>
        </article>

        <form class="panel form" @submit.prevent="saveProfile">
          <div class="form-heading">
            <h2>{{ myProfile ? "Редактировать анкету" : "Новая анкета" }}</h2>
            <p>{{ myProfile ? "Изменения обновят сохраненную анкету." : "Навыки вводятся через запятую." }}</p>
          </div>
          <label>Имя <input v-model="profileForm.name" placeholder="Иван Иванов" /></label>
          <label>Город <input v-model="profileForm.city" placeholder="Москва" /></label>
          <label>Контакт <input v-model="profileForm.contact" placeholder="@username или email" /></label>
          <label>О себе <textarea v-model="profileForm.bio" placeholder="Коротко о себе"></textarea></label>
          <label>Могу научить <input v-model="profileForm.can_teach" placeholder="Vue, Python, шахматы" /></label>
          <label>Хочу научиться <input v-model="profileForm.wants_to_learn" placeholder="SQL, дизайн, английский" /></label>
          <label>Цвет профиля <input v-model="profileForm.avatar_color" type="color" /></label>
          <button class="primary">Сохранить анкету</button>
        </form>
      </section>

        </main>

        <nav class="bottom-nav">
          <button :class="{ active: activeTab === 'search' }" @click="activeTab = 'search'">
            <span class="nav-icon">⌕</span>
            Лента
          </button>
          <button :class="{ active: activeTab === 'profile' }" @click="activeTab = 'profile'">
            <span class="nav-icon">＋</span>
            Анкета
          </button>
          <button :class="{ active: activeTab === 'history' }" @click="activeTab = 'history'">
            <span class="nav-icon">♡</span>
            История
          </button>
        </nav>
      </div>
    </div>
  `,
}).mount("#app");
