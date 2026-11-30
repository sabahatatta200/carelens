FROM node:20-alpine

WORKDIR /app

# CareLens has no external npm dependencies, so the source can be copied directly.
COPY --chown=node:node . .

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

# Run as the non-root Node user. The data directory stays writable for demo bookings/payments.
USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
