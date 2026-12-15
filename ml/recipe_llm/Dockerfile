FROM python:3.11-slim

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY install_adapter.py prepare_dataset.py api.py ./

ENV RECIPE_ADAPTER_PATH=/models/vietnamese_chef_lora

EXPOSE 8001

CMD ["uvicorn", "api:app", "--host", "0.0.0.0", "--port", "8001"]
