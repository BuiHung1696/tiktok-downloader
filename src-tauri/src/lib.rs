// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
use serde::{Deserialize, Serialize};
use std::process::{Command, Stdio};
use std::io::{BufRead, BufReader, Write};
use std::path::Path;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, Emitter};

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct VideoInfo {
    pub id: String,
    pub title: String,
    pub url: String,
    pub thumbnail: String,
    pub views: u64,
    pub likes: u64,
    pub comments: u64,
    pub duration: u64,
    pub author: String,
    pub play_url: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct DownloadProgress {
    pub video_id: String,
    pub progress: f64,
    pub speed: String,
    pub status: String, // "queued", "downloading", "completed", "failed"
    pub error_msg: Option<String>,
}

// Structures to parse yt-dlp flat playlist JSON
#[derive(Deserialize, Debug)]
struct YtdlpVideo {
    id: Option<String>,
    title: Option<String>,
    url: Option<String>,
    view_count: Option<u64>,
    like_count: Option<u64>,
    comment_count: Option<u64>,
    duration: Option<f64>,
    uploader: Option<String>,
    thumbnails: Option<Vec<YtdlpThumbnail>>,
}

#[derive(Deserialize, Debug)]
struct YtdlpThumbnail {
    url: Option<String>,
}

// Structures to parse TikWM search JSON
#[derive(Deserialize, Debug)]
struct TikwmResponse {
    code: i32,
    msg: String,
    data: Option<TikwmData>,
}

#[derive(Deserialize, Debug)]
struct TikwmData {
    videos: Option<Vec<TikwmVideo>>,
}

#[derive(Deserialize, Debug)]
struct TikwmVideo {
    video_id: Option<String>,
    title: Option<String>,
    play: Option<String>,
    play_count: Option<u64>,
    digg_count: Option<u64>,
    comment_count: Option<u64>,
    duration: Option<u64>,
    cover: Option<String>,
    author: Option<TikwmAuthor>,
}

#[derive(Deserialize, Debug)]
struct TikwmAuthor {
    unique_id: Option<String>,
    nickname: Option<String>,
}

#[tauri::command]
async fn get_default_download_directory(app_handle: AppHandle) -> Result<String, String> {
    app_handle
        .path()
        .download_dir()
        .map(|path| path.to_string_lossy().to_string())
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn select_download_directory() -> Result<Option<String>, String> {
    let folder = rfd::FileDialog::new().pick_folder();
    Ok(folder.map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
async fn search_tiktok_videos(
    search_type: String,
    query: String,
    limit: Option<u32>,
    ytdlp_path: Option<String>,
    cookies_browser: Option<String>,
) -> Result<Vec<VideoInfo>, String> {
    let clean_query = query.trim().replace("@", "");
    let limit_val = limit.unwrap_or(40);
    
    if search_type == "username" {
        // Run yt-dlp --flat-playlist --dump-json
        let exe = ytdlp_path.unwrap_or_else(|| "yt-dlp".to_string());
        let url = format!("https://www.tiktok.com/@{}", clean_query);
        let limit_str = limit_val.to_string();
        
        let mut args = vec![
            "--flat-playlist".to_string(),
            "--dump-json".to_string(),
            "--playlist-end".to_string(),
            limit_str,
            "--no-update".to_string(),
        ];

        if let Some(ref cb) = cookies_browser {
            if !cb.is_empty() {
                args.push("--cookies-from-browser".to_string());
                args.push(cb.clone());
            }
        }

        args.push(url);

        let mut cmd = Command::new(&exe);
        cmd.args(&args);
        
        #[cfg(not(target_os = "windows"))]
        {
            let path_env = std::env::var("PATH").unwrap_or_default();
            let new_path = format!("{}:/opt/homebrew/bin:/usr/local/bin", path_env);
            cmd.env("PATH", new_path);
        }

        let output = cmd.output();

        match output {
            Ok(out) => {
                if !out.status.success() {
                    let err_str = String::from_utf8_lossy(&out.stderr);
                    return Err(format!("yt-dlp error: {}", err_str));
                }
                
                let stdout_str = String::from_utf8_lossy(&out.stdout);
                let mut videos = Vec::new();
                
                for line in stdout_str.lines() {
                    if let Ok(v) = serde_json::from_str::<YtdlpVideo>(line) {
                        let id = v.id.unwrap_or_default();
                        if id.is_empty() { continue; }
                        
                        let uploader = v.uploader.clone().unwrap_or_else(|| clean_query.clone());
                        let video_url = v.url.unwrap_or_else(|| format!("https://www.tiktok.com/@{}/video/{}", uploader, id));
                        let title = v.title.unwrap_or_default();
                        
                        let thumbnail = v.thumbnails
                            .as_ref()
                            .and_then(|t| t.first())
                            .and_then(|thumb| thumb.url.clone())
                            .unwrap_or_default();
                            
                        videos.push(VideoInfo {
                            id,
                            title,
                            url: video_url,
                            thumbnail,
                            views: v.view_count.unwrap_or(0),
                            likes: v.like_count.unwrap_or(0),
                            comments: v.comment_count.unwrap_or(0),
                            duration: v.duration.unwrap_or(0.0) as u64,
                            author: uploader,
                            play_url: None,
                        });
                    }
                }
                Ok(videos)
            }
            Err(e) => {
                Err(format!("Could not execute yt-dlp ({}). Check path or install it.", e))
            }
        }
    } else if search_type == "url" {
        // Direct URLs query one-by-one
        let urls: Vec<&str> = query.lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect();

        let mut videos = Vec::new();
        let client = reqwest::Client::new();

        for url in urls {
            let res = client
                .get("https://www.tikwm.com/api/")
                .query(&[("url", url)])
                .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
                .send()
                .await;

            if let Ok(response) = res {
                #[derive(Deserialize, Debug)]
                struct TikwmSingleResponse {
                    code: i32,
                    data: Option<TikwmSingleVideo>,
                }
                #[derive(Deserialize, Debug)]
                struct TikwmSingleVideo {
                    id: Option<String>,
                    title: Option<String>,
                    play: Option<String>,
                    play_count: Option<u64>,
                    digg_count: Option<u64>,
                    comment_count: Option<u64>,
                    duration: Option<u64>,
                    cover: Option<String>,
                    author: Option<TikwmAuthor>,
                }

                if let Ok(parsed) = response.json::<TikwmSingleResponse>().await {
                    if parsed.code == 0 {
                        if let Some(v) = parsed.data {
                            let id = v.id.unwrap_or_default();
                            if !id.is_empty() {
                                let author = v.author.as_ref().and_then(|a| a.unique_id.clone()).unwrap_or_default();
                                videos.push(VideoInfo {
                                    id,
                                    title: v.title.unwrap_or_default(),
                                    url: url.to_string(),
                                    thumbnail: v.cover.unwrap_or_default(),
                                    views: v.play_count.unwrap_or(0),
                                    likes: v.digg_count.unwrap_or(0),
                                    comments: v.comment_count.unwrap_or(0),
                                    duration: v.duration.unwrap_or(0),
                                    author,
                                    play_url: v.play,
                                });
                            }
                        }
                    }
                }
            }
        }
        Ok(videos)
    } else {
        // Keyword or Hashtag Search using TikWM API with Pagination
        let search_keyword = if search_type == "hashtag" {
            if query.starts_with("#") { query } else { format!("#{}", query) }
        } else {
            query
        };

        let client = reqwest::Client::new();
        let mut videos = Vec::new();
        let mut cursor = "0".to_string();
        let mut has_more = true;

        #[derive(Deserialize, Debug)]
        struct TikwmSearchResponse {
            code: i32,
            msg: String,
            data: Option<TikwmSearchData>,
        }
        #[derive(Deserialize, Debug)]
        struct TikwmSearchData {
            videos: Option<Vec<TikwmVideo>>,
            cursor: Option<serde_json::Value>,
            #[serde(rename = "hasMore")]
            has_more: Option<serde_json::Value>,
        }

        while has_more && videos.len() < limit_val as usize {
            let remaining = (limit_val as usize).saturating_sub(videos.len());
            let count_per_page = std::cmp::min(remaining, 30);
            
            let res = client
                .get("https://www.tikwm.com/api/feed/search")
                .query(&[
                    ("keywords", &search_keyword),
                    ("count", &count_per_page.to_string()),
                    ("cursor", &cursor),
                ])
                .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
                .send()
                .await
                .map_err(|e| format!("Network request failed: {}", e))?;

            let tikwm_res = res
                .json::<TikwmSearchResponse>()
                .await
                .map_err(|e| format!("Failed to parse JSON response: {}", e))?;

            if tikwm_res.code != 0 {
                if videos.is_empty() {
                    return Err(format!("TikWM API error: {}", tikwm_res.msg));
                } else {
                    break;
                }
            }

            if let Some(data) = tikwm_res.data {
                let mut added_any = false;
                if let Some(list) = data.videos {
                    for v in list {
                        let id = v.video_id.unwrap_or_default();
                        if id.is_empty() { continue; }

                        let author = v.author.as_ref().and_then(|a| a.unique_id.clone()).unwrap_or_default();
                        let video_url = format!("https://www.tiktok.com/@{}/video/{}", author, id);

                        videos.push(VideoInfo {
                            id,
                            title: v.title.unwrap_or_default(),
                            url: video_url,
                            thumbnail: v.cover.unwrap_or_default(),
                            views: v.play_count.unwrap_or(0),
                            likes: v.digg_count.unwrap_or(0),
                            comments: v.comment_count.unwrap_or(0),
                            duration: v.duration.unwrap_or(0),
                            author,
                            play_url: v.play,
                        });
                        added_any = true;
                        
                        if videos.len() >= limit_val as usize {
                            break;
                        }
                    }
                }

                if !added_any {
                    break;
                }

                // Update cursor
                if let Some(c) = data.cursor {
                    if c.is_string() {
                        cursor = c.as_str().unwrap().to_string();
                    } else if c.is_number() {
                        cursor = c.to_string();
                    } else {
                        break;
                    }
                } else {
                    break;
                }

                // Update has_more
                if let Some(hm) = data.has_more {
                    if hm.is_boolean() {
                        has_more = hm.as_bool().unwrap();
                    } else if hm.is_number() {
                        let hm_num = hm.as_i64().unwrap_or(0);
                        has_more = hm_num != 0;
                    } else if hm.is_string() {
                        let hm_str = hm.as_str().unwrap().to_lowercase();
                        has_more = hm_str == "true" || hm_str == "1";
                    } else {
                        has_more = false;
                    }
                } else {
                    has_more = false;
                }
            } else {
                break;
            }
        }

        Ok(videos)
    }
}

async fn fetch_tikwm_play_url(video_url: &str) -> Option<String> {
    let client = reqwest::Client::new();
    let res = client
        .get("https://www.tikwm.com/api/")
        .query(&[("url", video_url)])
        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        .send()
        .await
        .ok()?;

    #[derive(Deserialize, Debug)]
    struct SingleTikwmResponse {
        code: i32,
        data: Option<SingleTikwmData>,
    }
    #[derive(Deserialize, Debug)]
    struct SingleTikwmData {
        play: Option<String>,
    }

    let response = res.json::<SingleTikwmResponse>().await.ok()?;
    if response.code == 0 {
        response.data.and_then(|d| d.play)
    } else {
        None
    }
}

#[tauri::command]
async fn search_youtube_videos(
    search_type: String,
    query: String,
    limit: Option<u32>,
    ytdlp_path: Option<String>,
    cookies_browser: Option<String>,
) -> Result<Vec<VideoInfo>, String> {
    let exe = ytdlp_path.unwrap_or_else(|| "yt-dlp".to_string());
    let limit_val = limit.unwrap_or(30);
    let limit_str = limit_val.to_string();

    let mut args = vec![
        "--flat-playlist".to_string(),
        "--dump-json".to_string(),
        "--playlist-end".to_string(),
        limit_str.clone(),
        "--no-update".to_string(),
    ];

    if let Some(ref cb) = cookies_browser {
        if !cb.is_empty() {
            args.push("--cookies-from-browser".to_string());
            args.push(cb.clone());
        }
    }

    if search_type == "keyword" {
        args.push(format!("ytsearch{}:{}", limit_val, query));
    } else if search_type == "username" {
        let clean_channel = query.trim().replace("@", "");
        let channel_url = if query.starts_with("http") {
            query.clone()
        } else {
            format!("https://www.youtube.com/@{}/videos", clean_channel)
        };
        args.push(channel_url);
    } else if search_type == "url" {
        let urls: Vec<&str> = query.lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect();
        if urls.is_empty() {
            return Ok(Vec::new());
        }
        if let Some(pos) = args.iter().position(|x| x == "--playlist-end") {
            args.remove(pos);
            args.remove(pos);
        }
        for url in urls {
            args.push(url.to_string());
        }
    } else {
        return Err("Unsupported search type".to_string());
    }

    let mut cmd = Command::new(&exe);
    cmd.args(&args);

    #[cfg(not(target_os = "windows"))]
    {
        let path_env = std::env::var("PATH").unwrap_or_default();
        let new_path = format!("{}:/opt/homebrew/bin:/usr/local/bin", path_env);
        cmd.env("PATH", new_path);
    }

    let output = cmd.output();

    match output {
        Ok(out) => {
            if !out.status.success() {
                let err_str = String::from_utf8_lossy(&out.stderr);
                if out.stdout.is_empty() {
                    return Err(format!("yt-dlp error: {}", err_str));
                }
            }

            let stdout_str = String::from_utf8_lossy(&out.stdout);
            let mut videos = Vec::new();

            for line in stdout_str.lines() {
                if let Ok(v) = serde_json::from_str::<YtdlpVideo>(line) {
                    let id = v.id.unwrap_or_default();
                    if id.is_empty() { continue; }

                    let author = v.uploader.clone().unwrap_or_else(|| "YouTube Creator".to_string());
                    let video_url = v.url.clone().unwrap_or_else(|| format!("https://www.youtube.com/watch?v={}", id));
                    let title = v.title.unwrap_or_default();

                    let thumbnail = v.thumbnails
                        .as_ref()
                        .and_then(|t| t.first())
                        .and_then(|thumb| thumb.url.clone())
                        .unwrap_or_default();

                    videos.push(VideoInfo {
                        id,
                        title,
                        url: video_url,
                        thumbnail,
                        views: v.view_count.unwrap_or(0),
                        likes: v.like_count.unwrap_or(0),
                        comments: v.comment_count.unwrap_or(0),
                        duration: v.duration.unwrap_or(0.0) as u64,
                        author,
                        play_url: None,
                    });
                }
            }
            Ok(videos)
        }
        Err(e) => {
            Err(format!("Could not execute yt-dlp ({}). Check path or install it.", e))
        }
    }
}

#[tauri::command]
async fn search_facebook_videos(
    search_type: String,
    query: String,
    limit: Option<u32>,
    ytdlp_path: Option<String>,
    cookies_browser: Option<String>,
) -> Result<Vec<VideoInfo>, String> {
    let exe = ytdlp_path.unwrap_or_else(|| "yt-dlp".to_string());
    let limit_val = limit.unwrap_or(30);
    let limit_str = limit_val.to_string();

    let mut args = vec![
        "--flat-playlist".to_string(),
        "--dump-json".to_string(),
        "--playlist-end".to_string(),
        limit_str.clone(),
        "--no-update".to_string(),
    ];

    if let Some(ref cb) = cookies_browser {
        if !cb.is_empty() {
            args.push("--cookies-from-browser".to_string());
            args.push(cb.clone());
        }
    }

    if search_type == "username" {
        let clean_user = query.trim();
        let page_url = if clean_user.starts_with("http") {
            clean_user.to_string()
        } else {
            format!("https://www.facebook.com/{}/reels/", clean_user)
        };
        args.push(page_url);
    } else if search_type == "url" {
        let urls: Vec<&str> = query.lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect();
        if urls.is_empty() {
            return Ok(Vec::new());
        }
        if let Some(pos) = args.iter().position(|x| x == "--playlist-end") {
            args.remove(pos);
            args.remove(pos);
        }
        for url in urls {
            args.push(url.to_string());
        }
    } else {
        return Err("Unsupported search type".to_string());
    }

    let mut cmd = Command::new(&exe);
    cmd.args(&args);

    #[cfg(not(target_os = "windows"))]
    {
        let path_env = std::env::var("PATH").unwrap_or_default();
        let new_path = format!("{}:/opt/homebrew/bin:/usr/local/bin", path_env);
        cmd.env("PATH", new_path);
    }

    let output = cmd.output();

    match output {
        Ok(out) => {
            if !out.status.success() {
                let err_str = String::from_utf8_lossy(&out.stderr);
                if out.stdout.is_empty() {
                    return Err(format!("yt-dlp error: {}", err_str));
                }
            }

            let stdout_str = String::from_utf8_lossy(&out.stdout);
            let mut videos = Vec::new();

            for line in stdout_str.lines() {
                if let Ok(v) = serde_json::from_str::<YtdlpVideo>(line) {
                    let id = v.id.unwrap_or_default();
                    if id.is_empty() { continue; }

                    let author = v.uploader.clone().unwrap_or_else(|| "Facebook".to_string());
                    let video_url = v.url.clone().unwrap_or_else(|| format!("https://www.facebook.com/watch/?v={}", id));
                    let title = v.title.unwrap_or_default();

                    let thumbnail = v.thumbnails
                        .as_ref()
                        .and_then(|t| t.first())
                        .and_then(|thumb| thumb.url.clone())
                        .unwrap_or_default();

                    videos.push(VideoInfo {
                        id,
                        title,
                        url: video_url,
                        thumbnail,
                        views: v.view_count.unwrap_or(0),
                        likes: v.like_count.unwrap_or(0),
                        comments: v.comment_count.unwrap_or(0),
                        duration: v.duration.unwrap_or(0.0) as u64,
                        author,
                        play_url: None,
                    });
                }
            }
            Ok(videos)
        }
        Err(e) => {
            Err(format!("Could not execute yt-dlp ({}). Check path or install it.", e))
        }
    }
}

#[tauri::command]
async fn search_instagram_videos(
    search_type: String,
    query: String,
    limit: Option<u32>,
    ytdlp_path: Option<String>,
    cookies_browser: Option<String>,
) -> Result<Vec<VideoInfo>, String> {
    let exe = ytdlp_path.unwrap_or_else(|| "yt-dlp".to_string());
    let limit_val = limit.unwrap_or(30);
    let limit_str = limit_val.to_string();

    let mut args = vec![
        "--flat-playlist".to_string(),
        "--dump-json".to_string(),
        "--playlist-end".to_string(),
        limit_str.clone(),
        "--no-update".to_string(),
    ];

    if let Some(ref cb) = cookies_browser {
        if !cb.is_empty() {
            args.push("--cookies-from-browser".to_string());
            args.push(cb.clone());
        }
    }

    if search_type == "username" {
        let clean_user = query.trim().replace("@", "");
        let profile_url = if clean_user.starts_with("http") {
            clean_user.to_string()
        } else {
            format!("https://www.instagram.com/{}/", clean_user)
        };
        args.push(profile_url);
    } else if search_type == "url" {
        let urls: Vec<&str> = query.lines()
            .map(|l| l.trim())
            .filter(|l| !l.is_empty())
            .collect();
        if urls.is_empty() {
            return Ok(Vec::new());
        }
        if let Some(pos) = args.iter().position(|x| x == "--playlist-end") {
            args.remove(pos);
            args.remove(pos);
        }
        for url in urls {
            args.push(url.to_string());
        }
    } else {
        return Err("Unsupported search type".to_string());
    }

    let mut cmd = Command::new(&exe);
    cmd.args(&args);

    #[cfg(not(target_os = "windows"))]
    {
        let path_env = std::env::var("PATH").unwrap_or_default();
        let new_path = format!("{}:/opt/homebrew/bin:/usr/local/bin", path_env);
        cmd.env("PATH", new_path);
    }

    let output = cmd.output();

    match output {
        Ok(out) => {
            if !out.status.success() {
                let err_str = String::from_utf8_lossy(&out.stderr);
                if out.stdout.is_empty() {
                    return Err(format!("yt-dlp error: {}", err_str));
                }
            }

            let stdout_str = String::from_utf8_lossy(&out.stdout);
            let mut videos = Vec::new();

            for line in stdout_str.lines() {
                if let Ok(v) = serde_json::from_str::<YtdlpVideo>(line) {
                    let id = v.id.unwrap_or_default();
                    if id.is_empty() { continue; }

                    let author = v.uploader.clone().unwrap_or_else(|| "Instagram".to_string());
                    let video_url = v.url.clone().unwrap_or_else(|| format!("https://www.instagram.com/p/{}/", id));
                    let title = v.title.unwrap_or_default();

                    let thumbnail = v.thumbnails
                        .as_ref()
                        .and_then(|t| t.first())
                        .and_then(|thumb| thumb.url.clone())
                        .unwrap_or_default();

                    videos.push(VideoInfo {
                        id,
                        title,
                        url: video_url,
                        thumbnail,
                        views: v.view_count.unwrap_or(0),
                        likes: v.like_count.unwrap_or(0),
                        comments: v.comment_count.unwrap_or(0),
                        duration: v.duration.unwrap_or(0.0) as u64,
                        author,
                        play_url: None,
                    });
                }
            }
            Ok(videos)
        }
        Err(e) => {
            Err(format!("Could not execute yt-dlp ({}). Check path or install it.", e))
        }
    }
}


#[tauri::command]
async fn download_video_stream(
    app_handle: AppHandle,
    video_id: String,
    video_url: String,
    play_url: Option<String>,
    download_dir: String,
    ytdlp_path: Option<String>,
    cookies_browser: Option<String>,
    _use_direct_download: bool,
) -> Result<(), String> {
    
    // Spawn in the background so the frontend can receive progress updates asynchronously
    tauri::async_runtime::spawn(async move {
        // Emit initial queued status
        let _ = app_handle.emit(
            "download-progress",
            DownloadProgress {
                video_id: video_id.clone(),
                progress: 0.0,
                speed: "0 KB/s".to_string(),
                status: "downloading".to_string(),
                error_msg: None,
            },
        );

        let mut success = false;
        let mut last_error = String::new();

        // Target path
        let sanitized_id = video_id.replace("/", "_").replace("\\", "_");
        let dest_path = Path::new(&download_dir).join(format!("{}.mp4", sanitized_id));
        let dest_str = dest_path.to_string_lossy().to_string();

        let mut target_play_url = play_url.clone();
        
        // If play_url is missing, resolve it on-the-fly using TikWM API (useful for username searches)
        if target_play_url.is_none() {
            if let Some(resolved_url) = fetch_tikwm_play_url(&video_url).await {
                target_play_url = Some(resolved_url);
            }
        }

        // Always prioritize direct download from TikWM play URL first if available
        if let Some(ref url) = target_play_url {
            match download_direct_url(&app_handle, &video_id, url, &dest_str).await {
                Ok(_) => {
                    success = true;
                }
                Err(e) => {
                    last_error = format!("Tải trực tiếp thất bại: {}. Đang thử tải qua yt-dlp.", e);
                }
            }
        }

        // If direct download was not attempted, or failed, fallback to yt-dlp
        if !success {
            let exe = ytdlp_path.unwrap_or_else(|| "yt-dlp".to_string());
            match download_via_ytdlp(&app_handle, &video_id, &video_url, &exe, &download_dir, cookies_browser.clone()).await {
                Ok(_) => {
                    success = true;
                }
                Err(e) => {
                    last_error = format!("Lỗi tải qua yt-dlp: {}", e);
                }
            }
        }

        if success {
            let _ = app_handle.emit(
                "download-progress",
                DownloadProgress {
                    video_id: video_id.clone(),
                    progress: 100.0,
                    speed: "0 KB/s".to_string(),
                    status: "completed".to_string(),
                    error_msg: None,
                },
            );
        } else {
            let _ = app_handle.emit(
                "download-progress",
                DownloadProgress {
                    video_id: video_id.clone(),
                    progress: 0.0,
                    speed: "0 KB/s".to_string(),
                    status: "failed".to_string(),
                    error_msg: Some(last_error),
                },
            );
        }
    });

    Ok(())
}

async fn download_direct_url(
    app_handle: &AppHandle,
    video_id: &str,
    url: &str,
    dest_path: &str,
) -> Result<(), String> {
    let client = reqwest::Client::new();
    let res = client
        .get(url)
        .header("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36")
        .send()
        .await
        .map_err(|e| format!("HTTP request failed: {}", e))?;

    if !res.status().is_success() {
        return Err(format!("Server returned error status: {}", res.status()));
    }

    let total_size = res.content_length().unwrap_or(0);
    let mut file = std::fs::File::create(dest_path)
        .map_err(|e| format!("Failed to create destination file: {}", e))?;

    let mut bytes = res.bytes_stream();
    let mut downloaded: u64 = 0;
    
    use futures_util::StreamExt;
    let start_time = std::time::Instant::now();
    let mut last_emit = std::time::Instant::now();

    while let Some(chunk_result) = bytes.next().await {
        let chunk = chunk_result.map_err(|e| format!("Failed to download chunk: {}", e))?;
        file.write_all(&chunk)
            .map_err(|e| format!("Failed to write to file: {}", e))?;
        
        downloaded += chunk.len() as u64;
        
        // Emit progress every ~200ms
        if last_emit.elapsed().as_millis() > 200 && total_size > 0 {
            let progress = (downloaded as f64 / total_size as f64) * 100.0;
            let elapsed_secs = start_time.elapsed().as_secs_f64();
            let speed_val = if elapsed_secs > 0.0 {
                downloaded as f64 / elapsed_secs
            } else {
                0.0
            };
            
            let speed_str = format_speed(speed_val);
            let _ = app_handle.emit(
                "download-progress",
                DownloadProgress {
                    video_id: video_id.to_string(),
                    progress,
                    speed: speed_str,
                    status: "downloading".to_string(),
                    error_msg: None,
                },
            );
            last_emit = std::time::Instant::now();
        }
    }

    Ok(())
}

async fn download_via_ytdlp(
    app_handle: &AppHandle,
    video_id: &str,
    video_url: &str,
    exe_path: &str,
    download_dir: &str,
    cookies_browser: Option<String>,
) -> Result<(), String> {
    // We run: yt-dlp <video_url> -o <download_dir>/<video_id>.%(ext)s
    let output_template = format!("{}/%(title)s_{}.%(ext)s", download_dir, video_id);

    let mut args = vec![
        "--no-update".to_string(),
        "--newline".to_string(),
        "-f".to_string(),
        "bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best".to_string(),
        "-o".to_string(),
        output_template,
    ];

    if let Some(ref cb) = cookies_browser {
        if !cb.is_empty() {
            args.push("--cookies-from-browser".to_string());
            args.push(cb.clone());
        }
    }

    args.push(video_url.to_string());

    let mut cmd = Command::new(exe_path);
    cmd.args(&args)
    .stdout(Stdio::piped())
    .stderr(Stdio::piped());

    #[cfg(not(target_os = "windows"))]
    {
        let path_env = std::env::var("PATH").unwrap_or_default();
        let new_path = format!("{}:/opt/homebrew/bin:/usr/local/bin", path_env);
        cmd.env("PATH", new_path);
    }

    let mut child = cmd.spawn()
        .map_err(|e| format!("Failed to spawn yt-dlp: {}", e))?;

    let stdout = child.stdout.take().ok_or("Failed to get stdout pipe")?;
    let reader = BufReader::new(stdout);

    for line_result in reader.lines() {
        if let Ok(line) = line_result {
            // [download]  10.5% of  15.00MiB at  2.00MiB/s ETA 00:05
            // OR [download]  100% of  15.00MiB in 00:07
            if line.contains("[download]") {
                let parts: Vec<&str> = line.split_whitespace().collect();
                // Find percentage
                let mut pct = None;
                let mut speed = "Downloading...".to_string();

                for (i, part) in parts.iter().enumerate() {
                    if part.ends_with("%") {
                        if let Ok(p) = part.trim_end_matches('%').parse::<f64>() {
                            pct = Some(p);
                        }
                    }
                    if *part == "at" && i + 1 < parts.len() {
                        speed = parts[i + 1].to_string();
                    }
                }

                if let Some(progress) = pct {
                    let _ = app_handle.emit(
                        "download-progress",
                        DownloadProgress {
                            video_id: video_id.to_string(),
                            progress,
                            speed,
                            status: "downloading".to_string(),
                            error_msg: None,
                        },
                    );
                }
            }
        }
    }

    let status = child.wait().map_err(|e| format!("yt-dlp process error: {}", e))?;
    if !status.success() {
        return Err("yt-dlp exited with error".to_string());
    }

    Ok(())
}

fn format_speed(bytes_per_sec: f64) -> String {
    if bytes_per_sec >= 1024.0 * 1024.0 {
        format!("{:.2} MB/s", bytes_per_sec / (1024.0 * 1024.0))
    } else if bytes_per_sec >= 1024.0 {
        format!("{:.2} KB/s", bytes_per_sec / 1024.0)
    } else {
        format!("{} B/s", bytes_per_sec as u64)
    }
}

#[tauri::command]
async fn generate_speech(
    text: String,
    mode: String, // "auto", "clone", "design"
    ref_audio: Option<String>,
    ref_text: Option<String>,
    instruct: Option<String>,
    output_path: String,
    num_step: Option<u32>,
    guidance_scale: Option<f32>,
    speed: Option<f32>,
    t_shift: Option<f32>,
) -> Result<String, String> {
    let omnivoice_dir = "/Volumes/Data/Antigravity/OmniVoice";
    let exe = format!("{}/.venv/bin/omnivoice-infer", omnivoice_dir);

    let mut args = vec![
        "--text".to_string(),
        text,
        "--output".to_string(),
        output_path.clone(),
    ];

    if mode == "clone" {
        if let Some(audio) = ref_audio {
            args.push("--ref_audio".to_string());
            args.push(audio);
        } else {
            return Err("Cần có file âm thanh mẫu (reference audio) cho chế độ sao chép giọng!".to_string());
        }
        if let Some(txt) = ref_text {
            if !txt.trim().is_empty() {
                args.push("--ref_text".to_string());
                args.push(txt);
            }
        }
    } else if mode == "design" {
        if let Some(inst) = instruct {
            args.push("--instruct".to_string());
            args.push(inst);
        } else {
            return Err("Cần có thông số mô tả giọng nói (instructions) cho chế độ thiết kế giọng!".to_string());
        }
    }

    if let Some(steps) = num_step {
        args.push("--num_step".to_string());
        args.push(steps.to_string());
    }
    if let Some(scale) = guidance_scale {
        args.push("--guidance_scale".to_string());
        args.push(scale.to_string());
    }
    if let Some(sp) = speed {
        args.push("--speed".to_string());
        args.push(sp.to_string());
    }
    if let Some(shift) = t_shift {
        args.push("--t_shift".to_string());
        args.push(shift.to_string());
    }

    let mut cmd = Command::new(&exe);
    cmd.args(&args)
       .current_dir(omnivoice_dir)
       .env("HF_ENDPOINT", "https://hf-mirror.com")
       .stdout(Stdio::piped())
       .stderr(Stdio::piped());

    #[cfg(not(target_os = "windows"))]
    {
        let path_env = std::env::var("PATH").unwrap_or_default();
        let new_path = format!("{}:/opt/homebrew/bin:/usr/local/bin", path_env);
        cmd.env("PATH", new_path);
    }

    let output = cmd.output().map_err(|e| format!("Không thể khởi chạy OmniVoice: {}", e))?;
    
    if !output.status.success() {
        let err_str = String::from_utf8_lossy(&output.stderr);
        return Err(format!("Lỗi tạo giọng nói (OmniVoice): {}", err_str));
    }

    Ok(output_path)
}

#[tauri::command]
async fn select_audio_file() -> Result<Option<String>, String> {
    let file = rfd::FileDialog::new()
        .add_filter("Audio Files", &["wav", "mp3", "m4a", "flac"])
        .pick_file();
    Ok(file.map(|p| p.to_string_lossy().to_string()))
}

#[tauri::command]
async fn load_audio_file(path: String) -> Result<String, String> {
    use base64::Engine;
    let bytes = std::fs::read(&path).map_err(|e| format!("Không thể đọc file âm thanh: {}", e))?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(&bytes);
    
    let mime = if path.ends_with(".mp3") {
        "audio/mp3"
    } else if path.ends_with(".m4a") {
        "audio/mp4"
    } else if path.ends_with(".flac") {
        "audio/flac"
    } else {
        "audio/wav"
    };
    
    Ok(format!("data:{};base64,{}", mime, b64))
}

// --- LICENSE COMMANDS ---

#[tauri::command]
fn get_device_id() -> Result<String, String> {
    machine_uid::get().map_err(|e| format!("Không thể lấy ID thiết bị: {}", e))
}

#[derive(serde::Deserialize)]
struct ActivationResponse {
    success: bool,
    expiry_date: Option<String>,
    message: Option<String>,
}

#[tauri::command]
async fn activate_license_online(license_key: String, device_id: String) -> Result<String, String> {
    let client = reqwest::Client::new();
    let url = "https://api.seovua.vn/api/activate";

    let payload = serde_json::json!({
        "license_key": license_key,
        "device_id": device_id,
        "app_name": "tiktok-downloader",
    });

    let response = client.post(url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Không thể kết nối đến server xác thực: {}", e))?;

    let status = response.status();
    let res_text = response.text().await.map_err(|e| format!("Không thể đọc phản hồi từ server: {}", e))?;

    if !status.is_success() {
        if let Ok(res_json) = serde_json::from_str::<ActivationResponse>(&res_text) {
            if let Some(msg) = res_json.message {
                return Err(msg);
            }
        }
        return Err(format!("Lỗi server xác thực (Status {}): {}", status, res_text));
    }

    let res_json: ActivationResponse = serde_json::from_str(&res_text)
        .map_err(|e| format!("Phản hồi từ server không đúng định dạng JSON: {}. Phản hồi: {}", e, res_text))?;

    if res_json.success {
        let expiry = res_json.expiry_date.unwrap_or_else(|| "Không giới hạn".to_string());
        Ok(expiry)
    } else {
        Err(res_json.message.unwrap_or_else(|| "Kích hoạt thất bại!".to_string()))
    }
}

#[tauri::command]
async fn verify_license_online(license_key: String, device_id: String) -> Result<bool, String> {
    let client = reqwest::Client::new();
    let url = "https://api.seovua.vn/api/verify";

    let payload = serde_json::json!({
        "license_key": license_key,
        "device_id": device_id,
        "app_name": "tiktok-downloader",
    });

    let response = client.post(url)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Lỗi kết nối kiểm tra bản quyền: {}", e))?;

    let status = response.status();
    if !status.is_success() {
        return Ok(false);
    }

    let res_text = response.text().await.unwrap_or_default();
    if let Ok(res_json) = serde_json::from_str::<ActivationResponse>(&res_text) {
        Ok(res_json.success)
    } else {
        Ok(false)
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            get_default_download_directory,
            select_download_directory,
            search_tiktok_videos,
            search_youtube_videos,
            search_facebook_videos,
            search_instagram_videos,
            download_video_stream,
            generate_speech,
            select_audio_file,
            load_audio_file,
            get_device_id,
            activate_license_online,
            verify_license_online
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
