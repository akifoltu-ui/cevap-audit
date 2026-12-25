# Cevap Denetcisi / Answer Auditor -- offline REST API (no network access needed at run time)
FROM node:22-alpine
WORKDIR /app
COPY cevap_audit_v1_1.js veri_hal_v1.js motor_hal_v1_7.js denetci_hal_v1_3.js denetci_hal_v1_2.js ./
COPY ornek/makbuz_v1_6_1.json ./ornek/
RUN node cevap_audit_v1_1.js selftest
USER node
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8787/health >/dev/null || exit 1
CMD ["node", "cevap_audit_v1_1.js", "serve", "--host", "0.0.0.0", "--port", "8787"]
