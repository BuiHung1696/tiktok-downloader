import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { revealItemInDir } from "@tauri-apps/plugin-opener";
import { VideoInfo, DownloadJob, FilterCriteria, Settings } from "./types";
import "./App.css";

function App() {
  // Theme state
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    const saved = localStorage.getItem("theme");
    return (saved as "light" | "dark") || "dark";
  });

  // Settings state
  const [settings, setSettings] = useState<Settings>({
    ytdlpPath: localStorage.getItem("ytdlpPath") || "",
    useDirectDownload: localStorage.getItem("useDirectDownload") === "true",
    downloadDir: localStorage.getItem("downloadDir") || "",
    cookiesBrowser: localStorage.getItem("cookiesBrowser") || "",
  });

  // App states
  const [searchType, setSearchType] = useState<"username" | "keyword" | "hashtag" | "url">("keyword");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchLimit, setSearchLimit] = useState<number>(40);
  const [loading, setLoading] = useState(false);
  const [videos, setVideos] = useState<VideoInfo[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showSettings, setShowSettings] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  // OmniVoice states
  const [activeTab, setActiveTab] = useState<"downloader" | "youtube" | "facebook" | "instagram" | "omnivoice">("downloader");
  
  // YouTube states
  const [ytSearchType, setYtSearchType] = useState<"username" | "keyword" | "url">("keyword");
  const [ytSearchQuery, setYtSearchQuery] = useState("");
  const [ytSearchLimit, setYtSearchLimit] = useState<number>(30);
  const [ytLoading, setYtLoading] = useState(false);
  const [ytVideos, setYtVideos] = useState<VideoInfo[]>([]);
  const [ytSelectedIds, setYtSelectedIds] = useState<Set<string>>(new Set());
  const [ytFilters, setYtFilters] = useState<FilterCriteria>({
    searchText: "",
    minViews: 0,
    minLikes: 0,
    minComments: 0,
  });

  // Facebook states
  const fbSearchType = "url";
  const [fbSearchQuery, setFbSearchQuery] = useState("");
  const [fbLoading, setFbLoading] = useState(false);
  const [fbVideos, setFbVideos] = useState<VideoInfo[]>([]);
  const [fbSelectedIds, setFbSelectedIds] = useState<Set<string>>(new Set());
  const [fbFilters, setFbFilters] = useState<FilterCriteria>({
    searchText: "",
    minViews: 0,
    minLikes: 0,
    minComments: 0,
  });

  // Instagram states
  const igSearchType = "url";
  const [igSearchQuery, setIgSearchQuery] = useState("");
  const [igLoading, setIgLoading] = useState(false);
  const [igVideos, setIgVideos] = useState<VideoInfo[]>([]);
  const [igSelectedIds, setIgSelectedIds] = useState<Set<string>>(new Set());
  const [igFilters, setIgFilters] = useState<FilterCriteria>({
    searchText: "",
    minViews: 0,
    minLikes: 0,
    minComments: 0,
  });

  const [ttsText, setTtsText] = useState("");
  const [ttsMode, setTtsMode] = useState<"auto" | "clone" | "design">("auto");
  const [ttsRefAudio, setTtsRefAudio] = useState("");
  const [ttsRefText, setTtsRefText] = useState("");
  const [ttsInstruct, setTtsInstruct] = useState("female, low pitch, american accent");
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsError, setTtsError] = useState("");
  const [ttsSuccessFile, setTtsSuccessFile] = useState("");
  const [ttsSavedPath, setTtsSavedPath] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [ttsNumStep, setTtsNumStep] = useState(32);
  const [ttsGuidanceScale, setTtsGuidanceScale] = useState(2.0);
  const [ttsSpeed, setTtsSpeed] = useState(1.0);
  const [ttsTShift, setTtsTShift] = useState(0.1);

  // Filter criteria
  const [filters, setFilters] = useState<FilterCriteria>({
    minViews: 0,
    minLikes: 0,
    minComments: 0,
    searchText: "",
  });

  // Max value of views/likes/comments from current search to scale sliders
  const [maxMetrics, setMaxMetrics] = useState({
    views: 1000000,
    likes: 100000,
    comments: 10000,
  });

  // Download queue state
  const [downloads, setDownloads] = useState<Record<string, DownloadJob>>({});
  const [showQueue, setShowQueue] = useState(false);

  // Initialize download directory and theme
  useEffect(() => {
    // Apply theme
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  useEffect(() => {
    // Get default download directory if not set
    if (!settings.downloadDir) {
      invoke<string>("get_default_download_directory")
        .then((dir) => {
          setSettings((prev) => {
            const next = { ...prev, downloadDir: dir };
            localStorage.setItem("downloadDir", dir);
            return next;
          });
        })
        .catch((err) => {
          console.error("Lỗi lấy thư mục download mặc định:", err);
        });
    }
  }, []);

  // Listen to progress events from Rust backend
  useEffect(() => {
    let unlisten: (() => void) | undefined;

    const setupListener = async () => {
      unlisten = await listen<{
        video_id: string;
        progress: number;
        speed: string;
        status: "queued" | "downloading" | "completed" | "failed";
        error_msg: string | null;
      }>("download-progress", (event) => {
        const payload = event.payload;
        setDownloads((prev) => {
          const job = prev[payload.video_id];
          if (!job) return prev;

          return {
            ...prev,
            [payload.video_id]: {
              ...job,
              progress: payload.progress,
              speed: payload.speed,
              status: payload.status,
              errorMsg: payload.error_msg,
            },
          };
        });
      });
    };

    setupListener();

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  // Save settings helpers
  const updateSettings = (updates: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...updates };
      Object.entries(updates).forEach(([key, val]) => {
        localStorage.setItem(key, String(val));
      });
      return next;
    });
  };

  const handleSelectRefAudio = async () => {
    try {
      const file = await invoke<string | null>("select_audio_file");
      if (file) {
        setTtsRefAudio(file);
      }
    } catch (err) {
      console.error(err);
      setTtsError(String(err));
    }
  };

  const handleGenerateSpeech = async () => {
    if (!ttsText.trim()) {
      setTtsError("Vui lòng nhập văn bản cần tạo giọng nói!");
      return;
    }
    if (ttsMode === "clone" && !ttsRefAudio) {
      setTtsError("Vui lòng chọn file âm thanh mẫu (.wav, .mp3)!");
      return;
    }
    if (ttsMode === "design" && !ttsInstruct.trim()) {
      setTtsError("Vui lòng nhập mô tả giọng nói (Ví dụ: female, low pitch)!");
      return;
    }

    setTtsLoading(true);
    setTtsError("");
    setTtsSuccessFile("");
    setTtsSavedPath("");

    try {
      // Create output file path in the download folder
      const filename = `OmniVoice_TTS_${Date.now()}.wav`;
      const outPath = `${settings.downloadDir}/${filename}`;

      await invoke<string>("generate_speech", {
        text: ttsText,
        mode: ttsMode,
        refAudio: ttsMode === "clone" ? ttsRefAudio : null,
        refText: ttsMode === "clone" ? ttsRefText : null,
        instruct: ttsMode === "design" ? ttsInstruct : null,
        outputPath: outPath,
        numStep: ttsNumStep,
        guidanceScale: ttsGuidanceScale,
        speed: ttsSpeed,
        tShift: ttsTShift,
      });

      // Load base64 content so it plays without Tauri sandboxing errors
      const base64Url = await invoke<string>("load_audio_file", { path: outPath });
      setTtsSavedPath(outPath);
      setTtsSuccessFile(base64Url);
    } catch (err) {
      console.error(err);
      setTtsError(String(err));
    } finally {
      setTtsLoading(false);
    }
  };

  // Search logic
  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;

    setLoading(true);
    setErrorMessage("");
    setSelectedIds(new Set());

    try {
      const res = await invoke<VideoInfo[]>("search_tiktok_videos", {
        searchType,
        query: searchQuery,
        limit: searchLimit,
        ytdlpPath: settings.ytdlpPath || null,
        cookiesBrowser: settings.cookiesBrowser || null,
      });

      setVideos(res);

      if (res.length > 0) {
        // Calculate max values to scale sliders
        const maxV = Math.max(...res.map((v) => v.views), 1000);
        const maxL = Math.max(...res.map((v) => v.likes), 100);
        const maxC = Math.max(...res.map((v) => v.comments), 10);
        setMaxMetrics({ views: maxV, likes: maxL, comments: maxC });
      } else {
        setErrorMessage("Không tìm thấy video nào. Vui lòng thử lại!");
      }
    } catch (err) {
      console.error(err);
      setErrorMessage(String(err));
    } finally {
      setLoading(false);
    }
  };

  // YouTube Search Logic
  const handleYtSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytSearchQuery.trim()) return;

    setYtLoading(true);
    setErrorMessage("");
    setYtVideos([]);
    setYtSelectedIds(new Set());

    try {
      const res = await invoke<VideoInfo[]>("search_youtube_videos", {
        searchType: ytSearchType,
        query: ytSearchQuery,
        limit: ytSearchLimit,
        ytdlpPath: settings.ytdlpPath || null,
        cookiesBrowser: settings.cookiesBrowser || null,
      });

      setYtVideos(res);

      if (res.length === 0) {
        setErrorMessage("Không tìm thấy video YouTube nào. Vui lòng thử lại!");
      }
    } catch (err) {
      console.error(err);
      setErrorMessage(String(err));
    } finally {
      setYtLoading(false);
    }
  };

  // Facebook Search Logic
  const handleFbSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fbSearchQuery.trim()) return;

    setFbLoading(true);
    setErrorMessage("");
    setFbVideos([]);
    setFbSelectedIds(new Set());

    try {
      const res = await invoke<VideoInfo[]>("search_facebook_videos", {
        searchType: fbSearchType,
        query: fbSearchQuery,
        limit: null,
        ytdlpPath: settings.ytdlpPath || null,
        cookiesBrowser: settings.cookiesBrowser || null,
      });

      setFbVideos(res);

      if (res.length === 0) {
        setErrorMessage("Không tìm thấy video Facebook nào. Vui lòng thử lại!");
      }
    } catch (err) {
      console.error(err);
      setErrorMessage(String(err));
    } finally {
      setFbLoading(false);
    }
  };

  // Instagram Search Logic
  const handleIgSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!igSearchQuery.trim()) return;

    setIgLoading(true);
    setErrorMessage("");
    setIgVideos([]);
    setIgSelectedIds(new Set());

    try {
      const res = await invoke<VideoInfo[]>("search_instagram_videos", {
        searchType: igSearchType,
        query: igSearchQuery,
        limit: null,
        ytdlpPath: settings.ytdlpPath || null,
        cookiesBrowser: settings.cookiesBrowser || null,
      });

      setIgVideos(res);

      if (res.length === 0) {
        setErrorMessage("Không tìm thấy bài viết/video Instagram nào. Vui lòng thử lại!");
      }
    } catch (err) {
      console.error(err);
      setErrorMessage(String(err));
    } finally {
      setIgLoading(false);
    }
  };

  // Directory picker logic
  const selectDirectory = async () => {
    try {
      const dir = await invoke<string | null>("select_download_directory");
      if (dir) {
        updateSettings({ downloadDir: dir });
      }
    } catch (err) {
      console.error("Lỗi chọn thư mục:", err);
      setErrorMessage(String(err));
    }
  };

  // Filter TikTok videos
  const filteredVideos = videos.filter((v) => {
    const matchesViews = v.views >= filters.minViews;
    const matchesLikes = v.likes >= filters.minLikes;
    const matchesComments = v.comments >= filters.minComments;
    const matchesText =
      filters.searchText === "" ||
      v.title.toLowerCase().includes(filters.searchText.toLowerCase()) ||
      v.author.toLowerCase().includes(filters.searchText.toLowerCase());

    return matchesViews && matchesLikes && matchesComments && matchesText;
  });

  // Filter YouTube videos
  const filteredYtVideos = ytVideos.filter((v) => {
    const matchesViews = v.views >= ytFilters.minViews;
    const matchesText =
      ytFilters.searchText === "" ||
      v.title.toLowerCase().includes(ytFilters.searchText.toLowerCase()) ||
      v.author.toLowerCase().includes(ytFilters.searchText.toLowerCase());

    return matchesViews && matchesText;
  });

  // Filter Facebook videos
  const filteredFbVideos = fbVideos.filter((v) => {
    const matchesViews = v.views >= fbFilters.minViews;
    const matchesText =
      fbFilters.searchText === "" ||
      v.title.toLowerCase().includes(fbFilters.searchText.toLowerCase()) ||
      v.author.toLowerCase().includes(fbFilters.searchText.toLowerCase());

    return matchesViews && matchesText;
  });

  // Filter Instagram videos
  const filteredIgVideos = igVideos.filter((v) => {
    const matchesViews = v.views >= igFilters.minViews;
    const matchesText =
      igFilters.searchText === "" ||
      v.title.toLowerCase().includes(igFilters.searchText.toLowerCase()) ||
      v.author.toLowerCase().includes(igFilters.searchText.toLowerCase());

    return matchesViews && matchesText;
  });

  // Select all / Deselect all (TikTok)
  const handleSelectAll = () => {
    const newSelected = new Set(selectedIds);
    const visibleIds = filteredVideos.map((v) => v.id);
    const allSelected = visibleIds.every((id) => selectedIds.has(id));

    if (allSelected) {
      visibleIds.forEach((id) => newSelected.delete(id));
    } else {
      visibleIds.forEach((id) => newSelected.add(id));
    }
    setSelectedIds(newSelected);
  };

  const handleSelectOne = (id: string) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedIds(newSelected);
  };

  // Select all / Deselect all (YouTube)
  const handleSelectYtVideo = (id: string) => {
    const newSelected = new Set(ytSelectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setYtSelectedIds(newSelected);
  };

  const toggleSelectAllYt = () => {
    if (ytSelectedIds.size === filteredYtVideos.length) {
      setYtSelectedIds(new Set());
    } else {
      setYtSelectedIds(new Set(filteredYtVideos.map((v) => v.id)));
    }
  };

  // Select all / Deselect all (Facebook)
  const handleSelectFbVideo = (id: string) => {
    const newSelected = new Set(fbSelectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setFbSelectedIds(newSelected);
  };

  const toggleSelectAllFb = () => {
    if (fbSelectedIds.size === filteredFbVideos.length) {
      setFbSelectedIds(new Set());
    } else {
      setFbSelectedIds(new Set(filteredFbVideos.map((v) => v.id)));
    }
  };

  // Select all / Deselect all (Instagram)
  const handleSelectIgVideo = (id: string) => {
    const newSelected = new Set(igSelectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setIgSelectedIds(newSelected);
  };

  const toggleSelectAllIg = () => {
    if (igSelectedIds.size === filteredIgVideos.length) {
      setIgSelectedIds(new Set());
    } else {
      setIgSelectedIds(new Set(filteredIgVideos.map((v) => v.id)));
    }
  };

  // Generic Download process
  const startDownload = async (idsToDownload: string[], sourceList: VideoInfo[]) => {
    if (idsToDownload.length === 0) return;

    setStatusMessage(`Đang chuẩn bị tải ${idsToDownload.length} video...`);
    setShowQueue(true);

    const newJobs = { ...downloads };

    // Register jobs
    idsToDownload.forEach((id) => {
      const video = sourceList.find((v) => v.id === id);
      if (video) {
        newJobs[id] = {
          videoId: id,
          title: video.title || `Video ${id}`,
          progress: 0,
          speed: "Đang chờ...",
          status: "queued",
          errorMsg: null,
        };
      }
    });
    setDownloads(newJobs);

    // Call invoke for each
    for (const id of idsToDownload) {
      const video = sourceList.find((v) => v.id === id);
      if (video) {
        try {
          await invoke("download_video_stream", {
            videoId: id,
            videoUrl: video.url,
            playUrl: video.play_url,
            downloadDir: settings.downloadDir,
            ytdlpPath: settings.ytdlpPath || null,
            cookiesBrowser: settings.cookiesBrowser || null,
            useDirectDownload: settings.useDirectDownload,
          });
        } catch (err) {
          console.error("Lỗi kích hoạt download cho", id, err);
          setDownloads((prev) => ({
            ...prev,
            [id]: {
              ...prev[id],
              status: "failed",
              errorMsg: String(err),
            },
          }));
        }
      }
    }

    setStatusMessage("Đã thêm các video vào hàng đợi tải.");
    setTimeout(() => setStatusMessage(""), 4000);
  };

  const triggerDownloads = () => {
    startDownload(Array.from(selectedIds), videos);
    setSelectedIds(new Set());
  };

  const downloadSelectedYt = () => {
    startDownload(Array.from(ytSelectedIds), ytVideos);
    setYtSelectedIds(new Set());
  };

  const downloadSelectedFb = () => {
    startDownload(Array.from(fbSelectedIds), fbVideos);
    setFbSelectedIds(new Set());
  };

  const downloadSelectedIg = () => {
    startDownload(Array.from(igSelectedIds), igVideos);
    setIgSelectedIds(new Set());
  };

  // Helper formatting view counts
  const formatNumber = (num: number) => {
    if (num >= 1000000) {
      return (num / 1000000).toFixed(1) + "M";
    }
    if (num >= 1000) {
      return (num / 1000).toFixed(1) + "K";
    }
    return num.toString();
  };

  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainder = secs % 60;
    return `${mins}:${remainder.toString().padStart(2, "0")}`;
  };

  return (
    <div className="app-container">
      {/* Top Navbar */}
      <header className="navbar">
        <div className="logo-section">
          <svg className="tiktok-icon" viewBox="0 0 24 24" width="24" height="24">
            <path
              fill="currentColor"
              d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.17-2.89-.74-3.99-1.72-.08-.07-.17-.17-.25-.25v6.07c.1 4.44-3.33 8.79-7.9 9.07-4.14.3-8.26-2.5-9.35-6.52-1.28-4.47 1.34-9.58 5.7-10.74 1.1-.3 2.2-.33 3.32-.19V9.72c-.89-.25-1.85-.23-2.73.1-2.17.76-3.4 3.23-2.67 5.43.64 2.05 2.87 3.34 4.97 2.89 1.69-.32 2.84-1.83 2.76-3.55V.02z"
            />
          </svg>
          <h1>TikTok Downloader</h1>
        </div>

        <div className="tab-navigation">
          <button
            className={`tab-btn ${activeTab === "downloader" ? "active" : ""}`}
            onClick={() => setActiveTab("downloader")}
          >
            Tải Video TikTok
          </button>
          <button
            className={`tab-btn ${activeTab === "youtube" ? "active" : ""}`}
            onClick={() => setActiveTab("youtube")}
          >
            Tải Video YouTube
          </button>
          <button
            className={`tab-btn ${activeTab === "facebook" ? "active" : ""}`}
            onClick={() => setActiveTab("facebook")}
          >
            Tải Video Facebook
          </button>
          <button
            className={`tab-btn ${activeTab === "instagram" ? "active" : ""}`}
            onClick={() => setActiveTab("instagram")}
          >
            Tải Video Instagram
          </button>
          <button
            className={`tab-btn ${activeTab === "omnivoice" ? "active" : ""}`}
            onClick={() => setActiveTab("omnivoice")}
          >
            Tạo Giọng Nói (OmniVoice)
          </button>
        </div>

        <div className="nav-actions">
          {/* Active Download Icon badge */}
          <button
            className={`btn-icon ${showQueue ? "active" : ""}`}
            onClick={() => setShowQueue(!showQueue)}
            title="Hàng đợi tải xuống"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3" />
            </svg>
            {Object.values(downloads).filter((j) => j.status === "downloading" || j.status === "queued")
              .length > 0 && (
              <span className="badge">
                {
                  Object.values(downloads).filter(
                    (j) => j.status === "downloading" || j.status === "queued"
                  ).length
                }
              </span>
            )}
          </button>

          {/* Theme toggle */}
          <button
            className="btn-icon"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            title="Đổi giao diện"
          >
            {theme === "light" ? (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="5" />
                <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
              </svg>
            )}
          </button>

          {/* Settings button */}
          <button
            className={`btn-icon ${showSettings ? "active" : ""}`}
            onClick={() => setShowSettings(!showSettings)}
            title="Cài đặt"
          >
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
            </svg>
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      {activeTab === "downloader" ? (
        <main className="main-layout">
        {/* Left Search / Filter Panel */}
        <section className="control-panel">
          {/* Search form */}
          <form className="card search-form" onSubmit={handleSearch}>
            <h2>Quét Video</h2>
            <div className="input-group">
              <label>Loại Tìm Kiếm</label>
              <div className="tab-group">
                <button
                  type="button"
                  className={searchType === "keyword" ? "active" : ""}
                  onClick={() => { setSearchType("keyword"); setSearchQuery(""); }}
                >
                  Từ Khoá
                </button>
                <button
                  type="button"
                  className={searchType === "hashtag" ? "active" : ""}
                  onClick={() => { setSearchType("hashtag"); setSearchQuery(""); }}
                >
                  Hashtag
                </button>
                <button
                  type="button"
                  className={searchType === "username" ? "active" : ""}
                  onClick={() => { setSearchType("username"); setSearchQuery(""); }}
                >
                  Kênh (User)
                </button>
                <button
                  type="button"
                  className={searchType === "url" ? "active" : ""}
                  onClick={() => { setSearchType("url"); setSearchQuery(""); }}
                >
                  Liên Kết
                </button>
              </div>
            </div>

            {searchType !== "url" && (
              <div className="input-group">
                <label>Số lượng video tối đa quét</label>
                <input
                  type="number"
                  min="1"
                  max="200"
                  value={searchLimit}
                  onChange={(e) => setSearchLimit(Math.max(1, parseInt(e.target.value) || 1))}
                  disabled={loading}
                />
              </div>
            )}

            <div className="input-group search-input-group">
              <label>
                {searchType === "username"
                  ? "Tên người dùng (không cần @)"
                  : searchType === "hashtag"
                  ? "Nhập thẻ Hashtag"
                  : searchType === "url"
                  ? "Danh sách liên kết TikTok (Mỗi dòng 1 URL)"
                  : "Nhập từ khóa tìm kiếm"}
              </label>
              {searchType === "url" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%" }}>
                  <textarea
                    placeholder="Ví dụ:&#10;https://www.tiktok.com/@username/video/1234567890&#10;https://vt.tiktok.com/ZS123456/"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    disabled={loading}
                    style={{
                      width: "100%",
                      height: "100px",
                      padding: "10px 12px",
                      border: "1px solid var(--border-color)",
                      backgroundColor: "var(--bg-primary)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--border-radius-sm)",
                      fontSize: "13px",
                      resize: "none",
                      outline: "none",
                      fontFamily: "inherit"
                    }}
                  />
                  <button type="submit" className="btn btn-primary" disabled={loading} style={{ width: "100%", justifyContent: "center", gap: "8px" }}>
                    {loading ? (
                      <div className="spinner"></div>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        Quét liên kết
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="search-box">
                  <input
                    type="text"
                    placeholder={
                      searchType === "username"
                        ? "Ví dụ: khaby.lame"
                        : searchType === "hashtag"
                        ? "Ví dụ: funny"
                        : "Ví dụ: mèo tinh nghịch"
                    }
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    disabled={loading}
                  />
                  <button type="submit" className="btn btn-primary" disabled={loading}>
                    {loading ? (
                      <div className="spinner"></div>
                    ) : (
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      </svg>
                    )}
                  </button>
                </div>
              )}
            </div>
          </form>

          {/* Filters card */}
          {videos.length > 0 && (
            <div className="card filters-card animate-fade">
              <h2>Bộ Lọc Kết Quả</h2>

              <div className="input-group">
                <label>Lọc từ khoá tiêu đề / Tác giả</label>
                <input
                  type="text"
                  placeholder="Nhập chữ cần tìm..."
                  value={filters.searchText}
                  onChange={(e) => setFilters({ ...filters, searchText: e.target.value })}
                />
              </div>

              <div className="input-group">
                <div className="slider-label">
                  <span>Số lượt xem tối thiểu</span>
                  <span className="badge-value">{formatNumber(filters.minViews)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max={maxMetrics.views}
                  step={Math.ceil(maxMetrics.views / 50)}
                  value={filters.minViews}
                  onChange={(e) => setFilters({ ...filters, minViews: parseInt(e.target.value) })}
                />
              </div>

              <div className="input-group">
                <div className="slider-label">
                  <span>Số lượt thích tối thiểu</span>
                  <span className="badge-value">{formatNumber(filters.minLikes)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max={maxMetrics.likes}
                  step={Math.ceil(maxMetrics.likes / 50)}
                  value={filters.minLikes}
                  onChange={(e) => setFilters({ ...filters, minLikes: parseInt(e.target.value) })}
                />
              </div>

              <div className="input-group">
                <div className="slider-label">
                  <span>Số bình luận tối thiểu</span>
                  <span className="badge-value">{formatNumber(filters.minComments)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max={maxMetrics.comments}
                  step={Math.ceil(maxMetrics.comments / 50)}
                  value={filters.minComments}
                  onChange={(e) => setFilters({ ...filters, minComments: parseInt(e.target.value) })}
                />
              </div>

              <button
                className="btn btn-secondary btn-small"
                onClick={() =>
                  setFilters({ minViews: 0, minLikes: 0, minComments: 0, searchText: "" })
                }
              >
                Đặt lại bộ lọc
              </button>
            </div>
          )}

          {/* Download location settings */}
          <div className="card download-dir-card">
            <h2>Lưu Trữ</h2>
            <div className="input-group">
              <label>Thư mục tải về</label>
              <div className="dir-picker-box">
                <span className="dir-path" title={settings.downloadDir}>
                  {settings.downloadDir || "Chưa thiết lập"}
                </span>
                <button className="btn btn-secondary" onClick={selectDirectory}>
                  Chọn...
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Right Content / List area */}
        <section className="results-panel">
          {/* Status notifications */}
          {errorMessage && <div className="toast error animate-fade">{errorMessage}</div>}
          {statusMessage && <div className="toast success animate-fade">{statusMessage}</div>}

          {videos.length > 0 ? (
            <>
              {/* Batch Actions Head */}
              <div className="results-actions-bar card">
                <div className="actions-left">
                  <span className="count-label">
                    Đã hiển thị: <strong>{filteredVideos.length}</strong>/<strong>{videos.length}</strong> video
                    {selectedIds.size > 0 && (
                      <span className="selected-tag animate-fade">
                        (Đã chọn <strong>{selectedIds.size}</strong>)
                      </span>
                    )}
                  </span>
                </div>

                <div className="actions-right">
                  <button className="btn btn-secondary" onClick={handleSelectAll}>
                    {filteredVideos.every((v) => selectedIds.has(v.id))
                      ? "Bỏ chọn tất cả"
                      : "Chọn tất cả"}
                  </button>
                  <button
                    className="btn btn-primary"
                    disabled={selectedIds.size === 0}
                    onClick={triggerDownloads}
                  >
                    Tải {selectedIds.size > 0 ? `(${selectedIds.size})` : "mục đã chọn"}
                  </button>
                </div>
              </div>

              {/* Video List */}
              <div className="videos-grid">
                {filteredVideos.map((v) => {
                  const isSelected = selectedIds.has(v.id);
                  const isDownloading = downloads[v.id]?.status === "downloading";
                  const isCompleted = downloads[v.id]?.status === "completed";
                  const isQueued = downloads[v.id]?.status === "queued";

                  return (
                    <div
                      key={v.id}
                      className={`video-card card ${isSelected ? "selected" : ""} ${
                        isCompleted ? "downloaded" : ""
                      }`}
                      onClick={() => handleSelectOne(v.id)}
                    >
                      <div className="thumbnail-container">
                        <img src={v.thumbnail} alt={v.title} loading="lazy" />
                        <span className="duration">{formatDuration(v.duration)}</span>
                        
                        {/* Checkbox Overlay */}
                        <div className="checkbox-overlay">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            readOnly
                            onClick={(e) => e.stopPropagation()}
                          />
                        </div>

                        {/* Status overlays */}
                        {isDownloading && (
                          <div className="status-overlay downloading">
                            <div className="spinner"></div>
                            <span>{Math.round(downloads[v.id].progress)}%</span>
                          </div>
                        )}
                        {isQueued && (
                          <div className="status-overlay queued">
                            <span>Đang chờ...</span>
                          </div>
                        )}
                        {isCompleted && (
                          <div className="status-overlay completed">
                            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                            </svg>
                          </div>
                        )}
                      </div>

                      <div className="card-info">
                        <span className="author">@{v.author}</span>
                        <h3 className="title" title={v.title}>
                          {v.title || "Không có tiêu đề"}
                        </h3>
                        
                        <div className="metrics">
                          <span className="metric" title="Lượt xem">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                              <circle cx="12" cy="12" r="3" />
                            </svg>
                            {formatNumber(v.views)}
                          </span>
                          <span className="metric" title="Lượt thích">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                            </svg>
                            {formatNumber(v.likes)}
                          </span>
                          <span className="metric" title="Lượt bình luận">
                            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                            </svg>
                            {formatNumber(v.comments)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="empty-state card animate-fade">
              <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
              <h3>Bắt đầu quét video</h3>
              <p>Chọn loại quét và nhập thông tin tìm kiếm ở bảng bên trái để hiển thị danh sách video TikTok.</p>
            </div>
          )}
        </section>
      </main>
      ) : activeTab === "youtube" ? (
        <main className="main-layout animate-fade">
          {/* Left Search / Filter Panel */}
          <section className="control-panel">
            {/* Search form */}
            <form className="card search-form" onSubmit={handleYtSearch}>
              <h2>Quét Video YouTube</h2>
              <div className="input-group">
                <label>Loại Tìm Kiếm</label>
                <div className="tab-group">
                  <button
                    type="button"
                    className={ytSearchType === "keyword" ? "active" : ""}
                    onClick={() => { setYtSearchType("keyword"); setYtSearchQuery(""); }}
                  >
                    Từ Khoá
                  </button>
                  <button
                    type="button"
                    className={ytSearchType === "username" ? "active" : ""}
                    onClick={() => { setYtSearchType("username"); setYtSearchQuery(""); }}
                  >
                    Kênh
                  </button>
                  <button
                    type="button"
                    className={ytSearchType === "url" ? "active" : ""}
                    onClick={() => { setYtSearchType("url"); setYtSearchQuery(""); }}
                  >
                    Liên Kết
                  </button>
                </div>
              </div>

              {ytSearchType !== "url" && (
                <div className="input-group">
                  <label>Số lượng video tối đa quét</label>
                  <input
                    type="number"
                    min="1"
                    max="200"
                    value={ytSearchLimit}
                    onChange={(e) => setYtSearchLimit(Math.max(1, parseInt(e.target.value) || 1))}
                    disabled={ytLoading}
                  />
                </div>
              )}

              <div className="input-group search-input-group">
                <label>
                  {ytSearchType === "username"
                    ? "Tên kênh/Handle (ví dụ: @LofiGirl)"
                    : ytSearchType === "url"
                    ? "Danh sách liên kết YouTube (Mỗi dòng 1 URL)"
                    : "Nhập từ khóa tìm kiếm"}
                </label>
                {ytSearchType === "url" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%" }}>
                    <textarea
                      placeholder="Ví dụ:&#10;https://www.youtube.com/watch?v=dQw4w9WgXcQ&#10;https://youtu.be/dQw4w9WgXcQ"
                      value={ytSearchQuery}
                      onChange={(e) => setYtSearchQuery(e.target.value)}
                      disabled={ytLoading}
                      style={{
                        width: "100%",
                        height: "100px",
                        padding: "10px 12px",
                        border: "1px solid var(--border-color)",
                        backgroundColor: "var(--bg-primary)",
                        color: "var(--text-primary)",
                        borderRadius: "var(--border-radius-sm)",
                        fontSize: "13px",
                        resize: "none",
                        outline: "none",
                        fontFamily: "inherit"
                      }}
                    />
                    <button type="submit" className="btn btn-primary" disabled={ytLoading} style={{ width: "100%", justifyContent: "center", gap: "8px" }}>
                      {ytLoading ? (
                        <div className="spinner"></div>
                      ) : (
                        <>
                          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
                            <circle cx="11" cy="11" r="8" />
                            <line x1="21" y1="21" x2="16.65" y2="16.65" />
                          </svg>
                          Quét liên kết
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <div className="search-box">
                    <input
                      type="text"
                      placeholder={
                        ytSearchType === "username"
                          ? "Ví dụ: @LofiGirl"
                          : "Ví dụ: nhạc lofi thư giãn"
                      }
                      value={ytSearchQuery}
                      onChange={(e) => setYtSearchQuery(e.target.value)}
                      disabled={ytLoading}
                    />
                    <button type="submit" className="btn btn-primary" disabled={ytLoading}>
                      {ytLoading ? (
                        <div className="spinner"></div>
                      ) : (
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                      )}
                    </button>
                  </div>
                )}
              </div>
            </form>

            {/* YouTube filters */}
            {ytVideos.length > 0 && (
              <div className="card filters-card animate-fade">
                <h2>Bộ Lọc Kết Quả</h2>

                <div className="input-group">
                  <label>Lọc từ khoá tiêu đề / Kênh</label>
                  <input
                    type="text"
                    placeholder="Nhập chữ cần tìm..."
                    value={ytFilters.searchText}
                    onChange={(e) => setYtFilters({ ...ytFilters, searchText: e.target.value })}
                  />
                </div>

                <div className="input-group">
                  <div className="slider-label">
                    <span>Số lượt xem tối thiểu</span>
                    <span className="value">{formatNumber(ytFilters.minViews)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max={Math.max(...ytVideos.map((v) => v.views), 1000)}
                    step={100}
                    value={ytFilters.minViews}
                    onChange={(e) => setYtFilters({ ...ytFilters, minViews: parseInt(e.target.value) || 0 })}
                  />
                </div>

                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setYtFilters({
                      searchText: "",
                      minViews: 0,
                      minLikes: 0,
                      minComments: 0,
                    })
                  }
                  style={{ marginTop: "5px" }}
                >
                  Xoá bộ lọc
                </button>
              </div>
            )}
          </section>

          {/* YouTube Video List Grid */}
          <section className="results-panel">
            {/* Status notifications */}
            {errorMessage && <div className="toast error animate-fade">{errorMessage}</div>}
            {statusMessage && <div className="toast success animate-fade">{statusMessage}</div>}

            {ytVideos.length > 0 ? (
              <>
                {/* Batch Actions Head */}
                <div className="results-actions-bar card">
                  <div className="actions-left">
                    <span className="count-label">
                      Đã hiển thị: <strong>{filteredYtVideos.length}</strong>/<strong>{ytVideos.length}</strong> video
                      {ytSelectedIds.size > 0 && (
                        <span className="selected-tag animate-fade">
                          (Đã chọn <strong>{ytSelectedIds.size}</strong>)
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="actions-right">
                    <button className="btn btn-secondary" onClick={toggleSelectAllYt}>
                      {filteredYtVideos.every((v) => ytSelectedIds.has(v.id))
                        ? "Bỏ chọn tất cả"
                        : "Chọn tất cả"}
                    </button>
                    <button
                      className="btn btn-primary"
                      disabled={ytSelectedIds.size === 0}
                      onClick={downloadSelectedYt}
                    >
                      Tải {ytSelectedIds.size > 0 ? `(${ytSelectedIds.size})` : "mục đã chọn"}
                    </button>
                  </div>
                </div>

                <div className="videos-grid">
                  {filteredYtVideos.map((v) => {
                    const isSelected = ytSelectedIds.has(v.id);
                    const isDownloading = downloads[v.id]?.status === "downloading";
                    const isQueued = downloads[v.id]?.status === "queued";
                    const isCompleted = downloads[v.id]?.status === "completed";

                    return (
                      <div
                        key={v.id}
                        className={`video-card card ${isSelected ? "selected" : ""} ${
                          isCompleted ? "downloaded" : ""
                        }`}
                        onClick={() => handleSelectYtVideo(v.id)}
                      >
                        <div className="thumbnail-container">
                          {v.thumbnail ? (
                            <img src={v.thumbnail} alt={v.title} loading="lazy" />
                          ) : (
                            <div className="no-thumbnail">No Thumbnail</div>
                          )}
                          <span className="duration">{formatDuration(v.duration)}</span>

                          <div className="checkbox-overlay">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              readOnly
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>

                          {/* Status overlays */}
                          {isDownloading && (
                            <div className="status-overlay downloading">
                              <div className="spinner"></div>
                              <span>{Math.round(downloads[v.id].progress)}%</span>
                            </div>
                          )}
                          {isQueued && (
                            <div className="status-overlay queued">
                              <span>Đang chờ...</span>
                            </div>
                          )}
                          {isCompleted && (
                            <div className="status-overlay completed">
                              <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                              </svg>
                            </div>
                          )}
                        </div>

                        <div className="card-info">
                          <span className="author">Channel: {v.author}</span>
                          <h3 className="title" title={v.title}>
                            {v.title || "Không có tiêu đề"}
                          </h3>

                          <div className="metrics">
                            <span className="metric" title="Lượt xem">
                              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                              </svg>
                              {formatNumber(v.views)}
                            </span>
                            {v.likes > 0 && (
                              <span className="metric" title="Lượt thích">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                                </svg>
                                {formatNumber(v.likes)}
                              </span>
                            )}
                            {v.comments > 0 && (
                              <span className="metric" title="Lượt bình luận">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                                </svg>
                                {formatNumber(v.comments)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="empty-state card animate-fade">
                <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M22.54 6.42a2.78 2.78 0 0 0-1.94-2C18.88 4 12 4 12 4s-6.88 0-8.6.46a2.78 2.78 0 0 0-1.94 2A29 29 0 0 0 1 11.75a29 29 0 0 0 .46 5.33A2.78 2.78 0 0 0 3.4 19c1.72.46 8.6.46 8.6.46s6.88 0 8.6-.46a2.78 2.78 0 0 0 1.94-2 29 29 0 0 0 .46-5.25 29 29 0 0 0-.46-5.33z" />
                  <polygon points="9.75 15.02 15.5 11.75 9.75 8.48 9.75 15.02" />
                </svg>
                <h3>Bắt đầu quét video</h3>
                <p>Nhập từ khóa, tên kênh hoặc dán liên kết để bắt đầu quét tìm video YouTube.</p>
              </div>
            )}
          </section>
        </main>
      ) : activeTab === "facebook" ? (
        <main className="main-layout animate-fade">
          {/* Left Search / Filter Panel */}
          <section className="control-panel">
            {/* Search form */}
            <form className="card search-form" onSubmit={handleFbSearch}>
              <h2>Quét Video Facebook</h2>

              <div className="input-group search-input-group">
                <label>Danh sách liên kết Facebook (Mỗi dòng 1 URL)</label>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%" }}>
                  <textarea
                    placeholder="Ví dụ:&#10;https://www.facebook.com/watch/?v=12345&#10;https://www.facebook.com/username/videos/12345"
                    value={fbSearchQuery}
                    onChange={(e) => setFbSearchQuery(e.target.value)}
                    disabled={fbLoading}
                    style={{
                      width: "100%",
                      height: "100px",
                      padding: "10px 12px",
                      border: "1px solid var(--border-color)",
                      backgroundColor: "var(--bg-primary)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--border-radius-sm)",
                      fontSize: "13px",
                      resize: "none",
                      outline: "none",
                      fontFamily: "inherit"
                    }}
                  />
                  <button type="submit" className="btn btn-primary" disabled={fbLoading} style={{ width: "100%", justifyContent: "center", gap: "8px" }}>
                    {fbLoading ? (
                      <div className="spinner"></div>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        Quét liên kết
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            {/* Facebook filters */}
            {fbVideos.length > 0 && (
              <div className="card filters-card animate-fade">
                <h2>Bộ Lọc Kết Quả</h2>

                <div className="input-group">
                  <label>Lọc từ khoá tiêu đề / Tác giả</label>
                  <input
                    type="text"
                    placeholder="Nhập chữ cần tìm..."
                    value={fbFilters.searchText}
                    onChange={(e) => setFbFilters({ ...fbFilters, searchText: e.target.value })}
                  />
                </div>

                <div className="input-group">
                  <div className="slider-label">
                    <span>Số lượt xem tối thiểu</span>
                    <span className="value">{formatNumber(fbFilters.minViews)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max={Math.max(...fbVideos.map((v) => v.views), 1000)}
                    step={100}
                    value={fbFilters.minViews}
                    onChange={(e) => setFbFilters({ ...fbFilters, minViews: parseInt(e.target.value) || 0 })}
                  />
                </div>

                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setFbFilters({
                      searchText: "",
                      minViews: 0,
                      minLikes: 0,
                      minComments: 0,
                    })
                  }
                  style={{ marginTop: "5px" }}
                >
                  Xoá bộ lọc
                </button>
              </div>
            )}

            {/* Download location settings */}
            <div className="card download-dir-card">
              <h2>Lưu Trữ</h2>
              <div className="input-group">
                <label>Thư mục tải về</label>
                <div className="dir-picker-box">
                  <span className="dir-path" title={settings.downloadDir}>
                    {settings.downloadDir || "Chưa thiết lập"}
                  </span>
                  <button className="btn btn-secondary" onClick={selectDirectory}>
                    Chọn...
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Facebook Video List Grid */}
          <section className="results-panel">
            {/* Status notifications */}
            {errorMessage && <div className="toast error animate-fade">{errorMessage}</div>}
            {statusMessage && <div className="toast success animate-fade">{statusMessage}</div>}

            {fbVideos.length > 0 ? (
              <>
                {/* Batch Actions Head */}
                <div className="results-actions-bar card">
                  <div className="actions-left">
                    <span className="count-label">
                      Đã hiển thị: <strong>{filteredFbVideos.length}</strong>/<strong>{fbVideos.length}</strong> video
                      {fbSelectedIds.size > 0 && (
                        <span className="selected-tag animate-fade">
                          (Đã chọn <strong>{fbSelectedIds.size}</strong>)
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="actions-right">
                    <button className="btn btn-secondary" onClick={toggleSelectAllFb}>
                      {filteredFbVideos.every((v) => fbSelectedIds.has(v.id))
                        ? "Bỏ chọn tất cả"
                        : "Chọn tất cả"}
                    </button>
                    <button
                      className="btn btn-primary"
                      disabled={fbSelectedIds.size === 0}
                      onClick={downloadSelectedFb}
                    >
                      Tải {fbSelectedIds.size > 0 ? `(${fbSelectedIds.size})` : "mục đã chọn"}
                    </button>
                  </div>
                </div>

                <div className="videos-grid">
                  {filteredFbVideos.map((v) => {
                    const isSelected = fbSelectedIds.has(v.id);
                    const isDownloading = downloads[v.id]?.status === "downloading";
                    const isQueued = downloads[v.id]?.status === "queued";
                    const isCompleted = downloads[v.id]?.status === "completed";

                    return (
                      <div
                        key={v.id}
                        className={`video-card card ${isSelected ? "selected" : ""} ${
                          isCompleted ? "downloaded" : ""
                        }`}
                        onClick={() => handleSelectFbVideo(v.id)}
                      >
                        <div className="thumbnail-container">
                          {v.thumbnail ? (
                            <img src={v.thumbnail} alt={v.title} loading="lazy" />
                          ) : (
                            <div className="no-thumbnail">No Thumbnail</div>
                          )}
                          <span className="duration">{formatDuration(v.duration)}</span>

                          <div className="checkbox-overlay">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              readOnly
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>

                          {/* Status overlays */}
                          {isDownloading && (
                            <div className="status-overlay downloading">
                              <div className="spinner"></div>
                              <span>{Math.round(downloads[v.id].progress)}%</span>
                            </div>
                          )}
                          {isQueued && (
                            <div className="status-overlay queued">
                              <span>Đang chờ...</span>
                            </div>
                          )}
                          {isCompleted && (
                            <div className="status-overlay completed">
                              <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                              </svg>
                            </div>
                          )}
                        </div>

                        <div className="card-info">
                          <span className="author">Page: {v.author}</span>
                          <h3 className="title" title={v.title}>
                            {v.title || "Không có tiêu đề"}
                          </h3>

                          <div className="metrics">
                            <span className="metric" title="Lượt xem">
                              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                              </svg>
                              {formatNumber(v.views)}
                            </span>
                            {v.likes > 0 && (
                              <span className="metric" title="Lượt thích">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                                </svg>
                                {formatNumber(v.likes)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="empty-state card animate-fade">
                <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />
                </svg>
                <h3>Bắt đầu quét video Facebook</h3>
                <p>Nhập tên trang hoặc dán liên kết để bắt đầu quét tìm video Facebook.</p>
              </div>
            )}
          </section>
        </main>
      ) : activeTab === "instagram" ? (
        <main className="main-layout animate-fade">
          {/* Left Search / Filter Panel */}
          <section className="control-panel">
            {/* Search form */}
            <form className="card search-form" onSubmit={handleIgSearch}>
              <h2>Quét Video Instagram</h2>

              <div className="input-group search-input-group">
                <label>Danh sách liên kết Instagram (Mỗi dòng 1 URL)</label>
                <div style={{ display: "flex", flexDirection: "column", gap: "10px", width: "100%" }}>
                  <textarea
                    placeholder="Ví dụ:&#10;https://www.instagram.com/p/12345&#10;https://www.instagram.com/reel/12345"
                    value={igSearchQuery}
                    onChange={(e) => setIgSearchQuery(e.target.value)}
                    disabled={igLoading}
                    style={{
                      width: "100%",
                      height: "100px",
                      padding: "10px 12px",
                      border: "1px solid var(--border-color)",
                      backgroundColor: "var(--bg-primary)",
                      color: "var(--text-primary)",
                      borderRadius: "var(--border-radius-sm)",
                      fontSize: "13px",
                      resize: "none",
                      outline: "none",
                      fontFamily: "inherit"
                    }}
                  />
                  <button type="submit" className="btn btn-primary" disabled={igLoading} style={{ width: "100%", justifyContent: "center", gap: "8px" }}>
                    {igLoading ? (
                      <div className="spinner"></div>
                    ) : (
                      <>
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <circle cx="11" cy="11" r="8" />
                          <line x1="21" y1="21" x2="16.65" y2="16.65" />
                        </svg>
                        Quét liên kết
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>

            {/* Instagram filters */}
            {igVideos.length > 0 && (
              <div className="card filters-card animate-fade">
                <h2>Bộ Lọc Kết Quả</h2>

                <div className="input-group">
                  <label>Lọc từ khoá tiêu đề / Tác giả</label>
                  <input
                    type="text"
                    placeholder="Nhập chữ cần tìm..."
                    value={igFilters.searchText}
                    onChange={(e) => setIgFilters({ ...igFilters, searchText: e.target.value })}
                  />
                </div>

                <div className="input-group">
                  <div className="slider-label">
                    <span>Số lượt xem tối thiểu</span>
                    <span className="value">{formatNumber(igFilters.minViews)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max={Math.max(...igVideos.map((v) => v.views), 1000)}
                    step={100}
                    value={igFilters.minViews}
                    onChange={(e) => setIgFilters({ ...igFilters, minViews: parseInt(e.target.value) || 0 })}
                  />
                </div>

                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    setIgFilters({
                      searchText: "",
                      minViews: 0,
                      minLikes: 0,
                      minComments: 0,
                    })
                  }
                  style={{ marginTop: "5px" }}
                >
                  Xoá bộ lọc
                </button>
              </div>
            )}

            {/* Download location settings */}
            <div className="card download-dir-card">
              <h2>Lưu Trữ</h2>
              <div className="input-group">
                <label>Thư mục tải về</label>
                <div className="dir-picker-box">
                  <span className="dir-path" title={settings.downloadDir}>
                    {settings.downloadDir || "Chưa thiết lập"}
                  </span>
                  <button className="btn btn-secondary" onClick={selectDirectory}>
                    Chọn...
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Instagram Video List Grid */}
          <section className="results-panel">
            {/* Status notifications */}
            {errorMessage && <div className="toast error animate-fade">{errorMessage}</div>}
            {statusMessage && <div className="toast success animate-fade">{statusMessage}</div>}

            {igVideos.length > 0 ? (
              <>
                {/* Batch Actions Head */}
                <div className="results-actions-bar card">
                  <div className="actions-left">
                    <span className="count-label">
                      Đã hiển thị: <strong>{filteredIgVideos.length}</strong>/<strong>{igVideos.length}</strong> video
                      {igSelectedIds.size > 0 && (
                        <span className="selected-tag animate-fade">
                          (Đã chọn <strong>{igSelectedIds.size}</strong>)
                        </span>
                      )}
                    </span>
                  </div>

                  <div className="actions-right">
                    <button className="btn btn-secondary" onClick={toggleSelectAllIg}>
                      {filteredIgVideos.every((v) => igSelectedIds.has(v.id))
                        ? "Bỏ chọn tất cả"
                        : "Chọn tất cả"}
                    </button>
                    <button
                      className="btn btn-primary"
                      disabled={igSelectedIds.size === 0}
                      onClick={downloadSelectedIg}
                    >
                      Tải {igSelectedIds.size > 0 ? `(${igSelectedIds.size})` : "mục đã chọn"}
                    </button>
                  </div>
                </div>

                <div className="videos-grid">
                  {filteredIgVideos.map((v) => {
                    const isSelected = igSelectedIds.has(v.id);
                    const isDownloading = downloads[v.id]?.status === "downloading";
                    const isQueued = downloads[v.id]?.status === "queued";
                    const isCompleted = downloads[v.id]?.status === "completed";

                    return (
                      <div
                        key={v.id}
                        className={`video-card card ${isSelected ? "selected" : ""} ${
                          isCompleted ? "downloaded" : ""
                        }`}
                        onClick={() => handleSelectIgVideo(v.id)}
                      >
                        <div className="thumbnail-container">
                          {v.thumbnail ? (
                            <img src={v.thumbnail} alt={v.title} loading="lazy" />
                          ) : (
                            <div className="no-thumbnail">No Thumbnail</div>
                          )}
                          <span className="duration">{formatDuration(v.duration)}</span>

                          <div className="checkbox-overlay">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              readOnly
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>

                          {/* Status overlays */}
                          {isDownloading && (
                            <div className="status-overlay downloading">
                              <div className="spinner"></div>
                              <span>{Math.round(downloads[v.id].progress)}%</span>
                            </div>
                          )}
                          {isQueued && (
                            <div className="status-overlay queued">
                              <span>Đang chờ...</span>
                            </div>
                          )}
                          {isCompleted && (
                            <div className="status-overlay completed">
                              <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
                                <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                              </svg>
                            </div>
                          )}
                        </div>

                        <div className="card-info">
                          <span className="author">User: {v.author}</span>
                          <h3 className="title" title={v.title}>
                            {v.title || "Không có tiêu đề"}
                          </h3>

                          <div className="metrics">
                            <span className="metric" title="Lượt xem">
                              <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                <circle cx="12" cy="12" r="3" />
                              </svg>
                              {formatNumber(v.views)}
                            </span>
                            {v.likes > 0 && (
                              <span className="metric" title="Lượt thích">
                                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5">
                                  <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                                </svg>
                                {formatNumber(v.likes)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="empty-state card animate-fade">
                <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
                <h3>Bắt đầu quét video Instagram</h3>
                <p>Nhập tên tài khoản hoặc dán liên kết để bắt đầu quét tìm video Instagram.</p>
              </div>
            )}
          </section>
        </main>
      ) : (
        <main className="main-layout">
          {/* Left panel: configurations */}
          <section className="control-panel">
            <div className="card">
              <h2>Cấu Hình Giọng Nói</h2>
              
              <div className="input-group">
                <label>Nội dung văn bản muốn đọc</label>
                <textarea
                  placeholder="Nhập nội dung văn bản tiếng Việt hoặc tiếng Anh..."
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                  disabled={ttsLoading}
                  style={{
                    width: "100%",
                    height: "120px",
                    padding: "10px 12px",
                    border: "1px solid var(--border-color)",
                    backgroundColor: "var(--bg-primary)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--border-radius-sm)",
                    fontSize: "13px",
                    resize: "none",
                    outline: "none",
                    fontFamily: "inherit"
                  }}
                />
              </div>

              <div className="input-group">
                <label>Chế độ phát giọng</label>
                <div className="tab-group" style={{ marginBottom: "14px" }}>
                  <button
                    type="button"
                    className={ttsMode === "auto" ? "active" : ""}
                    onClick={() => setTtsMode("auto")}
                    disabled={ttsLoading}
                  >
                    Tự động
                  </button>
                  <button
                    type="button"
                    className={ttsMode === "clone" ? "active" : ""}
                    onClick={() => setTtsMode("clone")}
                    disabled={ttsLoading}
                  >
                    Nhái giọng
                  </button>
                  <button
                    type="button"
                    className={ttsMode === "design" ? "active" : ""}
                    onClick={() => setTtsMode("design")}
                    disabled={ttsLoading}
                  >
                    Thiết kế
                  </button>
                </div>
              </div>

              {ttsMode === "clone" && (
                <div className="animate-fade">
                  <div className="input-group">
                    <label>File giọng mẫu (.wav, .mp3, .m4a)</label>
                    <div className="dir-picker-box">
                      <span className="dir-path" title={ttsRefAudio}>
                        {ttsRefAudio ? ttsRefAudio.split("/").pop() : "Chưa chọn file mẫu"}
                      </span>
                      <button 
                        className="btn btn-secondary btn-small" 
                        onClick={handleSelectRefAudio}
                        disabled={ttsLoading}
                      >
                        Chọn file...
                      </button>
                    </div>
                  </div>

                  <div className="input-group">
                    <label>Nội dung trong file mẫu (Tùy chọn)</label>
                    <input
                      type="text"
                      placeholder="Lời thoại trong file âm thanh mẫu..."
                      value={ttsRefText}
                      onChange={(e) => setTtsRefText(e.target.value)}
                      disabled={ttsLoading}
                    />
                    <span className="hint-text">Nếu để trống, mô hình sẽ tự động nhận diện giọng nói (ASR)</span>
                  </div>
                </div>
              )}

              {ttsMode === "design" && (
                <div className="input-group animate-fade">
                  <label>Mô tả tính chất giọng nói</label>
                  <input
                    type="text"
                    placeholder="Ví dụ: female, low pitch, american accent"
                    value={ttsInstruct}
                    onChange={(e) => setTtsInstruct(e.target.value)}
                    disabled={ttsLoading}
                  />
                  <span className="hint-text">Phân tách bằng dấu phẩy. Các nhãn: male/female, low/high pitch, accent, whisper, child/elderly...</span>
                </div>
              )}

              {/* Advanced settings collapsible toggle */}
              <div style={{ marginTop: "14px", borderTop: "1px solid var(--border-color)", paddingTop: "14px", marginBottom: "14px" }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                  disabled={ttsLoading}
                  style={{ width: "100%", justifyContent: "space-between", display: "flex", alignItems: "center" }}
                >
                  <span>Cấu hình nâng cao OmniVoice</span>
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    style={{
                      transform: showAdvanced ? "rotate(180deg)" : "rotate(0deg)",
                      transition: "transform 0.2s ease"
                    }}
                  >
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>

                {showAdvanced && (
                  <div className="animate-fade" style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "10px" }}>
                    <div className="input-group">
                      <div className="slider-label">
                        <span>Tốc độ đọc (Speed)</span>
                        <span className="badge-value">{ttsSpeed}x</span>
                      </div>
                      <input
                        type="range"
                        min="0.5"
                        max="2.0"
                        step="0.1"
                        value={ttsSpeed}
                        onChange={(e) => setTtsSpeed(parseFloat(e.target.value))}
                        disabled={ttsLoading}
                      />
                    </div>

                    <div className="input-group">
                      <div className="slider-label">
                        <span>Số bước khuếch tán (Steps)</span>
                        <span className="badge-value">{ttsNumStep}</span>
                      </div>
                      <input
                        type="range"
                        min="10"
                        max="100"
                        step="1"
                        value={ttsNumStep}
                        onChange={(e) => setTtsNumStep(parseInt(e.target.value))}
                        disabled={ttsLoading}
                      />
                    </div>

                    <div className="input-group">
                      <div className="slider-label">
                        <span>Guidance Scale (Độ bám mô tả)</span>
                        <span className="badge-value">{ttsGuidanceScale}</span>
                      </div>
                      <input
                        type="range"
                        min="0.5"
                        max="5.0"
                        step="0.1"
                        value={ttsGuidanceScale}
                        onChange={(e) => setTtsGuidanceScale(parseFloat(e.target.value))}
                        disabled={ttsLoading}
                      />
                    </div>

                    <div className="input-group">
                      <div className="slider-label">
                        <span>Time Shift (Độ trễ)</span>
                        <span className="badge-value">{ttsTShift}</span>
                      </div>
                      <input
                        type="range"
                        min="0.0"
                        max="1.0"
                        step="0.05"
                        value={ttsTShift}
                        onChange={(e) => setTtsTShift(parseFloat(e.target.value))}
                        disabled={ttsLoading}
                      />
                    </div>
                  </div>
                )}
              </div>

              <button
                className="btn btn-primary"
                style={{ width: "100%", marginTop: "10px" }}
                onClick={handleGenerateSpeech}
                disabled={ttsLoading}
              >
                {ttsLoading ? (
                  <>
                    <div className="spinner"></div>
                    Đang tạo giọng...
                  </>
                ) : (
                  <>
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                      <path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4M8 22h8" />
                    </svg>
                    Tạo Giọng Nói
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Right panel: results */}
          <section className="results-panel" style={{ justifyContent: "center", alignItems: "center" }}>
            {ttsLoading && (
              <div className="empty-state card animate-fade" style={{ borderStyle: "none" }}>
                <div className="spinner" style={{ width: "40px", height: "40px", borderColor: "rgba(0, 184, 122, 0.3)", borderTopColor: "var(--accent-color)" }}></div>
                <h3>Đang xử lý tạo giọng nói</h3>
                <p style={{ maxWidth: "340px" }}>OmniVoice đang tải dữ liệu mô hình và sinh giọng nói. Quá trình này có thể tốn từ 10 - 30 giây tùy theo độ dài của văn bản và thiết bị xử lý.</p>
              </div>
            )}

            {!ttsLoading && !ttsSuccessFile && !ttsError && (
              <div className="empty-state card animate-fade">
                <svg className="omnivoice-mic-icon" viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                  <path d="M19 10v1a7 7 0 0 1-14 0v-1M12 18v4M8 22h8" />
                </svg>
                <h3>Chuyển Văn Bản Thành Giọng Nói</h3>
                <p>Nhập văn bản và chọn cấu hình ở bảng bên trái để sinh tệp âm thanh giọng đọc tự nhiên.</p>
              </div>
            )}

            {ttsError && (
              <div className="empty-state card animate-fade" style={{ borderColor: "var(--danger-color)" }}>
                <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="var(--danger-color)" strokeWidth="1.5">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <h3 style={{ color: "var(--danger-color)" }}>Lỗi Tạo Giọng</h3>
                <p style={{ color: "var(--text-secondary)", maxWidth: "360px" }}>{ttsError}</p>
              </div>
            )}

            {ttsSuccessFile && !ttsLoading && (
              <div className="card animate-fade" style={{ width: "100%", maxWidth: "500px", padding: "24px" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "16px" }}>
                  <div style={{ width: "64px", height: "64px", borderRadius: "50%", backgroundColor: "var(--accent-light)", color: "var(--accent-color)", display: "flex", alignItems: "center", justifyItems: "center", justifyContent: "center" }}>
                    <svg viewBox="0 0 24 24" width="32" height="32" fill="currentColor">
                      <path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z" />
                    </svg>
                  </div>
                  <h3 style={{ fontSize: "16px", fontWeight: "700" }}>Tạo giọng thành công!</h3>
                  <div style={{ width: "100%", backgroundColor: "var(--bg-primary)", border: "1px solid var(--border-color)", borderRadius: "var(--border-radius-sm)", padding: "12px", fontSize: "12px", fontFamily: "monospace", color: "var(--text-secondary)", wordBreak: "break-all" }}>
                    <strong>Đường dẫn file:</strong><br />
                    {ttsSavedPath}
                  </div>
                  
                  {/* Local HTML5 Audio Player using safe base64 URL */}
                  <audio 
                    src={ttsSuccessFile} 
                    controls 
                    style={{ width: "100%", marginTop: "10px" }}
                    autoPlay
                  />
                  
                  <div style={{ display: "flex", gap: "12px", marginTop: "8px", width: "100%" }}>
                    <button 
                      className="btn btn-secondary" 
                      style={{ flex: 1 }}
                      onClick={() => revealItemInDir(ttsSavedPath)}
                    >
                      Mở thư mục lưu
                    </button>
                    <button 
                      className="btn btn-primary" 
                      style={{ flex: 1 }}
                      onClick={() => {
                        setTtsSuccessFile("");
                        setTtsSavedPath("");
                      }}
                    >
                      Tạo âm thanh khác
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </main>
      )}

      {/* Floating Download Queue Pane */}
      {showQueue && (
        <div className="queue-overlay animate-fade" onClick={() => setShowQueue(false)}>
          <div className="queue-panel card" onClick={(e) => e.stopPropagation()}>
            <div className="queue-header">
              <h2>Tiến Trình Tải Về</h2>
              <div className="queue-actions">
                <button
                  className="btn btn-secondary btn-small"
                  onClick={() => setDownloads({})}
                >
                  Xoá lịch sử
                </button>
                <button className="btn-icon" onClick={() => setShowQueue(false)}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>

            <div className="queue-list">
              {Object.keys(downloads).length === 0 ? (
                <div className="queue-empty">Chưa có video nào được tải</div>
              ) : (
                Object.values(downloads)
                  .reverse()
                  .map((job) => (
                    <div key={job.videoId} className={`queue-item ${job.status}`}>
                      <div className="queue-item-info">
                        <span className="queue-title" title={job.title}>
                          {job.title}
                        </span>
                        <div className="queue-meta">
                          <span className="queue-status-text">
                            {job.status === "completed"
                              ? "Hoàn thành"
                              : job.status === "failed"
                              ? "Lỗi"
                              : job.status === "downloading"
                              ? `Đang tải: ${job.speed}`
                              : "Đang chờ..."}
                          </span>
                          {job.status === "downloading" && (
                            <span className="queue-percent">{Math.round(job.progress)}%</span>
                          )}
                        </div>
                      </div>

                      <div className="queue-progress-bar-container">
                        <div
                          className="queue-progress-bar"
                          style={{ width: `${job.progress}%` }}
                        ></div>
                      </div>

                      {job.errorMsg && <div className="queue-error">{job.errorMsg}</div>}
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <div className="modal-overlay animate-fade" onClick={() => setShowSettings(false)}>
          <div className="modal-card card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Cài đặt ứng dụng</h2>
              <button className="btn-icon" onClick={() => setShowSettings(false)}>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="modal-body">
              <div className="input-group">
                <label>Đường dẫn đến file chạy yt-dlp (Tùy chọn)</label>
                <input
                  type="text"
                  placeholder="Mặc định: Sử dụng yt-dlp có sẵn trong biến hệ thống (PATH)"
                  value={settings.ytdlpPath}
                  onChange={(e) => updateSettings({ ytdlpPath: e.target.value })}
                />
                <span className="hint-text">
                  Dùng trong trường hợp app báo lỗi không tìm thấy `yt-dlp`. Ví dụ: /usr/local/bin/yt-dlp
                </span>
              </div>

              <div className="input-group checkbox-group">
                <input
                  type="checkbox"
                  id="direct-download"
                  checked={settings.useDirectDownload}
                  onChange={(e) => updateSettings({ useDirectDownload: e.target.checked })}
                />
                <label htmlFor="direct-download">
                  <strong>Ưu tiên tải trực tiếp (Tải tốc độ cao)</strong>
                </label>
              </div>
              <span className="hint-text checkbox-hint" style={{ marginBottom: "14px" }}>
                Khi bật, ứng dụng sẽ tải file MP4 trực tiếp không logo từ server TikWM trước.
                Nếu lỗi sẽ tự động chuyển sang dùng yt-dlp làm dự phòng. Giúp tải nhanh hơn và không cần cài yt-dlp.
              </span>

              <div className="input-group">
                <label>Sử dụng Cookies từ Trình duyệt (Cho Facebook/Instagram/YouTube)</label>
                <select
                  value={settings.cookiesBrowser}
                  onChange={(e) => updateSettings({ cookiesBrowser: e.target.value })}
                  style={{
                    padding: "10px 12px",
                    border: "1px solid var(--border-color)",
                    backgroundColor: "var(--bg-primary)",
                    color: "var(--text-primary)",
                    borderRadius: "var(--border-radius-sm)",
                    fontSize: "13px",
                    outline: "none",
                  }}
                >
                  <option value="">Không sử dụng cookies</option>
                  <option value="chrome">Google Chrome</option>
                  <option value="firefox">Mozilla Firefox</option>
                  <option value="edge">Microsoft Edge</option>
                  <option value="safari">Apple Safari</option>
                  <option value="opera">Opera</option>
                  <option value="brave">Brave</option>
                  <option value="vivaldi">Vivaldi</option>
                </select>
                <span className="hint-text">
                  Bắt buộc nếu tải video riêng tư, video giới hạn độ tuổi, hoặc quét trang cá nhân Instagram/Facebook bị chặn.
                  Vui lòng đăng nhập tài khoản của bạn trên trình duyệt đã chọn trước.
                </span>
              </div>
            </div>

            <div className="modal-footer">
              <button className="btn btn-primary" onClick={() => setShowSettings(false)}>
                Đóng cài đặt
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// --- ACTIVATION GUARD FOR LICENSE MANAGEMENT ---

function ActivationGuard({ children }: { children: React.ReactNode }) {
  const [deviceId, setDeviceId] = useState("");
  const [licenseKey, setLicenseKey] = useState("");
  const [isActivated, setIsActivated] = useState<boolean | null>(null);
  const [expiryDate, setExpiryDate] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(false);

  useEffect(() => {
    let active = true;

    async function initCheck() {
      try {
        const devId = await invoke<string>("get_device_id");
        if (!active) return;
        setDeviceId(devId);

        const savedKey = localStorage.getItem("activation_key");
        const lastVerifiedStr = localStorage.getItem("last_verified_at");
        const savedExpiry = localStorage.getItem("activation_expiry");

        if (savedExpiry) {
          setExpiryDate(savedExpiry);
        }

        if (savedKey) {
          setLicenseKey(savedKey);
          
          // Try to verify online
          try {
            const isValid = await invoke<boolean>("verify_license_online", { 
              licenseKey: savedKey, 
              deviceId: devId 
            });

            if (isValid) {
              localStorage.setItem("last_verified_at", new Date().toISOString());
              if (active) {
                setIsActivated(true);
                setLoading(false);
              }
              return;
            } else {
              // Server explicitly rejected the license (e.g. key blocked, deleted, or wrong device)
              // Clear settings and force activation popup
              localStorage.setItem("activation_key", "");
              localStorage.setItem("activation_expiry", "");
              if (active) {
                setLicenseKey("");
                setExpiryDate("");
                setIsActivated(false);
                setErrorMessage("Mã bản quyền đã bị khóa hoặc bị hủy liên kết bởi Admin!");
                setLoading(false);
              }
              return;
            }
          } catch (e) {
            console.warn("Lỗi kiểm tra bản quyền trực tuyến, chuyển sang kiểm tra offline:", e);
            
            // Offline grace period check (7 days) - ONLY run if online check failed due to connection/network error
            if (lastVerifiedStr) {
              const lastVerified = new Date(lastVerifiedStr).getTime();
              const now = new Date().getTime();
              const diffMs = now - lastVerified;
              const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

              if (diffMs > 0 && diffMs < sevenDaysMs) {
                const remainingDays = Math.ceil((sevenDaysMs - diffMs) / (24 * 60 * 60 * 1000));
                if (active) {
                  setStatusMessage(`Chế độ Offline (Cần kết nối mạng sau ${remainingDays} ngày)`);
                  setIsActivated(true);
                  setLoading(false);
                }
                return;
              }
            }
          }
        }
        if (active) {
          setIsActivated(false);
        }
      } catch (e) {
        console.error("Lỗi khi kiểm tra bản quyền:", e);
        if (active) {
          setIsActivated(false);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    initCheck();

    // Set up polling verification loop every 30 seconds
    const interval = setInterval(async () => {
      try {
        const savedKey = localStorage.getItem("activation_key");
        if (!savedKey) return;

        const devId = await invoke<string>("get_device_id");
        
        try {
          const isValid = await invoke<boolean>("verify_license_online", { 
            licenseKey: savedKey, 
            deviceId: devId 
          });

          if (!isValid) {
            // Admin blocked or deleted the key! Immediately deactivate in real-time
            localStorage.setItem("activation_key", "");
            localStorage.setItem("activation_expiry", "");
            if (active) {
              setLicenseKey("");
              setExpiryDate("");
              setIsActivated(false);
              setErrorMessage("Bản quyền của bạn đã bị khóa hoặc bị hủy kích hoạt từ xa bởi Admin!");
            }
          } else {
            // Still active, update last verified date
            localStorage.setItem("last_verified_at", new Date().toISOString());
            if (active) {
              setStatusMessage("");
            }
          }
        } catch (err) {
          // Network connection error during check - ignore and don't block
          console.warn("Real-time license check failed (network offline):", err);
        }
      } catch (e) {
        console.error("Error in real-time license check loop:", e);
      }
    }, 30000); // 30 seconds

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, []);

  async function handleActivate() {
    if (!licenseKey.trim()) {
      setErrorMessage("Vui lòng nhập Mã kích hoạt bản quyền!");
      return;
    }
    setErrorMessage("");
    setActivating(true);

    try {
      const expiry = await invoke<string>("activate_license_online", {
        licenseKey: licenseKey.trim(),
        deviceId
      });

      localStorage.setItem("activation_key", licenseKey.trim());
      localStorage.setItem("last_verified_at", new Date().toISOString());
      localStorage.setItem("activation_expiry", expiry);
      
      setExpiryDate(expiry);
      setIsActivated(true);
      setStatusMessage("");
    } catch (e: any) {
      setErrorMessage(e.toString() || "Kích hoạt thất bại. Vui lòng kiểm tra lại mã hoặc kết nối mạng!");
    } finally {
      setActivating(false);
    }
  }

  if (loading || isActivated === null) {
    return (
      <div style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        height: "100vh",
        background: "linear-gradient(135deg, #0d0f19 0%, #151829 100%)",
        color: "#fff",
        fontFamily: "system-ui, -apple-system, sans-serif"
      }}>
        <div className="loader-spinner" style={{
          width: "40px",
          height: "40px",
          border: "3px solid rgba(255,255,255,0.1)",
          borderTop: "3px solid #6366f1",
          borderRadius: "50%",
          animation: "spin 1s linear infinite",
          marginBottom: "16px"
        }}></div>
        <p style={{ color: "rgba(255,255,255,0.7)", fontSize: "0.95rem" }}>Đang kiểm tra thông tin bản quyền...</p>
        <style>{`
          @keyframes spin {
            0% { transform: rotate(0deg); }
            100% { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    );
  }

  if (!isActivated) {
    return (
      <div style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        minHeight: "100vh",
        padding: "20px",
        background: "linear-gradient(135deg, #070913 0%, #0f1120 50%, #070913 100%)",
        color: "#fff",
        fontFamily: "system-ui, -apple-system, sans-serif",
        overflowY: "auto",
        boxSizing: "border-box"
      }}>
        {/* Glow effect backdrops */}
        <div style={{
          position: "absolute",
          width: "300px",
          height: "300px",
          background: "radial-gradient(circle, rgba(99, 102, 241, 0.15) 0%, transparent 70%)",
          top: "10%",
          left: "20%",
          pointerEvents: "none"
        }}></div>
        <div style={{
          position: "absolute",
          width: "350px",
          height: "350px",
          background: "radial-gradient(circle, rgba(168, 85, 247, 0.12) 0%, transparent 70%)",
          bottom: "10%",
          right: "20%",
          pointerEvents: "none"
        }}></div>

        <div className="glass-card" style={{
          maxWidth: "480px",
          width: "100%",
          padding: "36px",
          borderRadius: "20px",
          backgroundColor: "rgba(20, 22, 38, 0.6)",
          backdropFilter: "blur(20px)",
          border: "1px solid rgba(255, 255, 255, 0.08)",
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5), inset 0 1px 0 rgba(255, 255, 255, 0.05)",
          zIndex: 10,
          boxSizing: "border-box"
        }}>
          <div style={{ textAlign: "center", marginBottom: "28px" }}>
            <div style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: "56px",
              height: "56px",
              borderRadius: "16px",
              background: "linear-gradient(135deg, rgba(99, 102, 241, 0.2) 0%, rgba(168, 85, 247, 0.2) 100%)",
              color: "#a855f7",
              marginBottom: "16px",
              border: "1px solid rgba(168, 85, 247, 0.3)",
              boxShadow: "0 0 20px rgba(168, 85, 247, 0.15)"
            }}>
              <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" x2="12" y1="15" y2="3" />
              </svg>
            </div>
            <h2 style={{ fontSize: "1.45rem", fontWeight: "bold", margin: "0 0 8px 0", letterSpacing: "0.5px" }}>TIKTOK DOWNLOADER</h2>
            <p style={{ color: "rgba(255, 255, 255, 0.6)", fontSize: "0.9rem", margin: 0 }}>Hệ thống kích hoạt bản quyền trực tuyến</p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
            {/* Device ID display */}
            <div>
              <label style={{ fontSize: "0.8rem", fontWeight: "600", color: "#a5b4fc", textTransform: "uppercase", display: "block", marginBottom: "6px" }}>Mã thiết bị của bạn (Device ID):</label>
              <div style={{ display: "flex", gap: "8px" }}>
                <input 
                  readOnly 
                  value={deviceId} 
                  style={{
                    flex: 1,
                    padding: "10px 12px",
                    borderRadius: "8px",
                    background: "rgba(10, 11, 20, 0.6)",
                    border: "1px solid rgba(255,255,255,0.08)",
                    color: "rgba(255,255,255,0.8)",
                    fontSize: "0.85rem",
                    outline: "none",
                    fontFamily: "monospace"
                  }} 
                />
                <button 
                  onClick={() => {
                    navigator.clipboard.writeText(deviceId);
                    alert("Đã sao chép Device ID vào bộ nhớ tạm!");
                  }} 
                  className="btn-secondary"
                  style={{
                    padding: "0 14px",
                    borderRadius: "8px",
                    fontSize: "0.85rem",
                    fontWeight: "500",
                    height: "38px",
                    backgroundColor: "rgba(255, 255, 255, 0.08)",
                    border: "none",
                    color: "#fff",
                    cursor: "pointer"
                  }}
                >
                  Copy
                </button>
              </div>
              <span style={{ fontSize: "0.75rem", color: "rgba(255,255,255,0.4)", display: "block", marginTop: "4px" }}>
                Gửi mã này cho quản trị viên để nhận mã kích hoạt tương ứng.
              </span>
            </div>

            {/* License key input */}
            <div>
              <label style={{ fontSize: "0.8rem", fontWeight: "600", color: "#a5b4fc", textTransform: "uppercase", display: "block", marginBottom: "6px" }}>Nhập mã kích hoạt (License Key):</label>
              <input 
                type="text" 
                placeholder="Nhập mã kích hoạt của bạn..." 
                value={licenseKey} 
                onChange={e => {
                  setLicenseKey(e.target.value);
                  setErrorMessage("");
                }} 
                style={{
                  width: "100%",
                  padding: "11px 12px",
                  borderRadius: "8px",
                  background: "rgba(255, 255, 255, 0.03)",
                  border: "1px solid rgba(255,255,255,0.12)",
                  color: "#fff",
                  fontSize: "0.9rem",
                  outline: "none",
                  boxSizing: "border-box",
                  transition: "all 0.2s"
                }}
              />
            </div>

            {errorMessage && (
              <div style={{
                padding: "10px 14px",
                borderRadius: "8px",
                backgroundColor: "rgba(239, 68, 68, 0.1)",
                border: "1px solid rgba(239, 68, 68, 0.25)",
                color: "#f87171",
                fontSize: "0.85rem",
                lineHeight: "1.4"
              }}>
                ⚠️ {errorMessage}
              </div>
            )}

            {/* Submit button */}
            <button 
              onClick={handleActivate} 
              disabled={activating}
              className="btn-primary"
              style={{
                width: "100%",
                padding: "12px",
                borderRadius: "8px",
                fontSize: "0.95rem",
                fontWeight: "600",
                letterSpacing: "0.5px",
                marginTop: "6px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "8px",
                backgroundColor: "#6366f1",
                border: "none",
                color: "#fff",
                cursor: "pointer"
              }}
            >
              {activating ? "Đang kích hoạt..." : "Kích hoạt bản quyền"}
            </button>
          </div>
        </div>

        {/* Footer notes */}
        <div style={{ marginTop: "24px", textAlign: "center", zIndex: 10 }}>
          <p style={{ color: "rgba(255,255,255,0.3)", fontSize: "0.8rem", margin: 0 }}>
            Hỗ trợ & Liên hệ: <a href="https://seovua.vn" target="_blank" style={{ color: "#a5b4fc", textDecoration: "none" }}>seovua.vn</a>
          </p>
        </div>
      </div>
    );
  }

  // Display status message in the main app header if in grace period offline
  return (
    <>
      {statusMessage && (
        <div style={{
          position: "fixed",
          top: 0,
          left: 0,
          right: 0,
          height: "26px",
          backgroundColor: "#f59e0b",
          color: "#0f172a",
          fontSize: "0.78rem",
          fontWeight: "600",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 999999,
          boxShadow: "0 2px 10px rgba(0,0,0,0.3)",
          fontFamily: "system-ui, -apple-system, sans-serif"
        }}>
          ⚠️ {statusMessage} (Hạn kích hoạt: {expiryDate})
        </div>
      )}
      {children}
    </>
  );
}

function AppWrapper() {
  return (
    <ActivationGuard>
      <App />
    </ActivationGuard>
  );
}

export default AppWrapper;
