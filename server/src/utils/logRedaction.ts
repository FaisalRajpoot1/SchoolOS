/** Request and response headers that carry a live session; never write them to logs. */
export const redact = {
  paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
  censor: '[hidden]',
};
