import urlJoin from 'url-join';

const apiUrl = (path: string) => {
    return urlJoin(process.env.NEXT_PUBLIC_SHIRASERU_API_URL ?? '', path);
};

export default apiUrl;