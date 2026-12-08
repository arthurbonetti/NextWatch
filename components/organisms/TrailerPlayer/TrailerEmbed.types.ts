export type TrailerEmbedProps = {
  videoId: string;
  titleName: string;
  onLoadEnd: () => void;
  onError: () => void;
  onOpenExternal: (url: string) => void;
};
