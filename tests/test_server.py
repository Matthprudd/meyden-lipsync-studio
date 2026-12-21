"""Intégration HTTP locale. Les tests ne font pas tourner d'IA."""
import importlib.util, pathlib, tempfile, threading, unittest
from unittest.mock import patch
from fastapi.testclient import TestClient
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location("studio_server",ROOT/"engine/server.py")
server=importlib.util.module_from_spec(spec);spec.loader.exec_module(server)

class Integration(unittest.TestCase):
    def setUp(self):
        self.c=TestClient(server.app,base_url="http://127.0.0.1:8765")
        self.headers={"Authorization":"Bearer "+server.TOKEN}
    def test_html(self):
        r=self.c.get("/");self.assertEqual(r.status_code,200);self.assertIn("LipSync Studio",r.text)
        self.assertEqual(self.c.get("/app.js").status_code,200)
    def test_health_and_auth(self):
        self.assertFalse(self.c.get("/api/health").json()["authenticated"])
        self.assertTrue(self.c.get("/api/health",headers=self.headers).json()["authenticated"])
        self.assertEqual(self.c.get("/api/jobs/foo").status_code,401)
    def test_unready_refusal(self):
        with patch.object(server,"READY",False):
            r=self.c.post("/api/jobs",headers=self.headers,files={"video":("some.mp4",b"x")})
            self.assertEqual(r.status_code,503)
    def test_validation(self):
        with tempfile.TemporaryDirectory() as d,patch.object(server,"SAVED",pathlib.Path(d)),patch.object(server,"READY",True):
            r=self.c.post("/api/jobs",headers=self.headers,files={"video":("some.txt",b"x")})
            self.assertEqual(r.status_code,400);self.assertEqual(list(pathlib.Path(d).iterdir()),[])
    def test_job_flow(self):
        # Stub explicite du rendu uniquement dans ce test.
        def stub(id,source,vocals):
            assert source.read_bytes()==b"test-media"
            (source.parent/"MEYDEN_LipSync_FINAL.mp4").write_bytes(b"test-output")
            server.update(id,status="complete",message="stub test terminé")
        with tempfile.TemporaryDirectory() as d,patch.object(server,"SAVED",pathlib.Path(d)),patch.object(server,"READY",True),patch.object(server,"inspect_media",return_value={"streams":[{"codec_type":"video"},{"codec_type":"audio"}]}),patch.object(server,"pipeline",side_effect=stub):
            r=self.c.post("/api/jobs",headers=self.headers,files={"video":("test.mp4",b"test-media")})
            self.assertEqual(r.status_code,202);id=r.json()["id"]
            import time
            for _ in range(50):
                j=self.c.get("/api/jobs/"+id,headers=self.headers).json()
                if j["status"]=="complete":break
                time.sleep(.02)
            self.assertEqual(j["status"],"complete")
            self.assertEqual(self.c.get("/api/jobs/"+id+"/result",headers=self.headers).content,b"test-output")
            self.assertEqual(self.c.delete("/api/jobs/"+id,headers=self.headers).status_code,200)
            self.assertFalse((pathlib.Path(d)/id).exists())

if __name__=="__main__":unittest.main()
