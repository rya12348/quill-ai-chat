FROM ollama/ollama:latest

# HF Spaces require the app to listen on port 7860, all interfaces
ENV OLLAMA_HOST=0.0.0.0:7860 \
    OLLAMA_ORIGINS=* \
    OLLAMA_KEEP_ALIVE=-1

# Bake the model into the image at build time so cold starts stay fast
RUN ollama serve > /dev/null 2>&1 & \
    pid=$!; \
    sleep 5; \
    ollama pull huihui_ai/qwen3-abliterated:8b; \
    kill $pid || true

EXPOSE 7860

CMD ["ollama", "serve"]
