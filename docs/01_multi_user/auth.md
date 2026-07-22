直接使用底层的 ByteCloud 个人 JWT SDK。

首次访问时 SDK 会跳转公司 SSO，登录后返回页面并签发当前员工的 JWT；前端可以从 JWT payload 中读取 username。

**最小实现**

安装 Vite 和 SDK，页面本身仍然只是原生 HTML/JS/CSS：

```sh
mkdir devbox-demo
cd devbox-demo
npm init -y
npm install @bytecloud/common-lib
npm install -D vite
```

`index.html：`
```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <title>DevBox Demo</title>
  </head>
  <body>
    <h1>你好，<span id="username">正在获取身份...</span></h1>
    <script type="module" src="/main.js"></script>
  </body>
</html>
```

`main.js：`
```js   
import { bytecloudAsyncJwtService } from '@bytecloud/common-lib';

function decodeJwtPayload(token) {
  const payload = token.split('.')[1]
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const padded = payload.padEnd(
    Math.ceil(payload.length / 4) * 4,
    '='
  );

  const bytes = Uint8Array.from(
    atob(padded),
    char => char.charCodeAt(0)
  );

  return JSON.parse(new TextDecoder().decode(bytes));
}

async function loadCurrentUser() {
  try {
    // CN/BOE DevBox 通常选择 cn；
    // SG/ROW 环境通常选择 i18n。
    const jwtService =
      await bytecloudAsyncJwtService.getServiceByPartition('cn');

    const jwt = await jwtService.getJwt();
    const payload = decodeJwtPayload(jwt);

    document.querySelector('#username').textContent =
      payload.username || payload.sub || '未知用户';
  } catch (error) {
    console.error('获取员工身份失败', error);
    document.querySelector('#username').textContent = '获取失败';
  }
}

loadCurrentUser();
```

启动：
```sh
npx vite --host 0.0.0.0 --port 5173
```
还需要做的一件事
你的 DevBox 网站域名需要加入 ByteCloud JWT 的 CORS 白名单，否则浏览器跨域获取 JWT 会被拦截。

- 参考：[前端接入字节云个人 JWT](https://cloud.bytedance.net/docs/bytecloud/docs/63c4c6df7e9d2a021ec21002/6530dd13edc2c702f6a9661c?x-resource-account=public&x-bc-region-id=bytedance)
- 参考：[JWT CORS 域名配置指引](https://cloud.bytedance.net/docs/bytecloud/docs/63c4c6df7e9d2a021ec21002/6530d3576a54bb0310fcefb4?x-resource-account=public&x-bc-region-id=bytedance)
建议给 DevBox 配一个稳定的内网域名再申请白名单；直接使用 IP 加端口容易遇到 CORS 和第三方 Cookie 问题。

这个方案适合展示用户名、个性化页面等 Demo。若用户名要用于权限控制、审计或写操作，仍需增加一个小后端，把 JWT 发给后端验签；不能只相信前端解码结果。也不要打印 JWT 或存入 localStorage。