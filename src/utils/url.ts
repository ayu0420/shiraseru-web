import urlJoin from 'url-join';

const url = (path: string) => {
  return urlJoin('/', process.env.NEXT_PUBLIC_BASE_PATH ?? '', path);
};

export default url;