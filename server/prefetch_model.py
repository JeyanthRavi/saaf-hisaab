"""Download the local speech model ahead of a demo; never downloads user audio."""
from pathlib import Path
import os


def main() -> None:
    from dotenv import load_dotenv
    from faster_whisper.utils import download_model

    project = Path(__file__).resolve().parent.parent
    load_dotenv(project / ".env", override=False)
    destination = Path(os.environ.get("WHISPER_MODEL_DIR", str(project / ".models" / "base"))).expanduser().resolve()
    download_model("base", output_dir=str(destination))
    print("Local Whisper base speech model downloaded and ready.")


if __name__ == "__main__":
    main()
