export interface VideoInfo {
  id: string;
  title: string;
  url: string;
  thumbnail: string;
  views: number;
  likes: number;
  comments: number;
  duration: number;
  author: string;
  play_url: string | null;
}

export interface DownloadJob {
  videoId: string;
  title: string;
  progress: number;
  speed: string;
  status: 'queued' | 'downloading' | 'completed' | 'failed';
  errorMsg: string | null;
}

export interface FilterCriteria {
  minViews: number;
  minLikes: number;
  minComments: number;
  searchText: string;
}

export interface Settings {
  ytdlpPath: string;
  useDirectDownload: boolean;
  downloadDir: string;
  cookiesBrowser: string;
}
