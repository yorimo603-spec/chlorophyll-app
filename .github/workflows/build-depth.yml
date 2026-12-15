name: Build depth

on:
  workflow_dispatch:

permissions:
  contents: write

jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 340
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-python@v5
        with:
          python-version: "3.11"

      - name: Install
        run: pip install numpy requests rasterio

      - name: Build depth tiles
        run: python backend/build_depth.py
        continue-on-error: true

      - name: Save tiles
        run: |
          git config user.name "github-actions"
          git config user.email "actions@github.com"
          git add docs/depth
          git diff --cached --quiet || git commit -m "Update depth tiles"
          git pull --rebase
          git push
