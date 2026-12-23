// 把所有請求（網頁與 WebSocket）轉給 bridge-pwa Worker
export default {
  async fetch(request, env) {
    return env.APP.fetch(request);
  },
};
