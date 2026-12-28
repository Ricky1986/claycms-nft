import { useRef, useState } from "react";
import { uploadFileToIPFS, uploadJSONToIPFS } from "../pinata";
import Marketplace from '../Marketplace.json';

export default function SellNFT ({ isOpen, onClose, onListed }) {
    const [formParams, updateFormParams] = useState({ name: '', description: '', series: '', price: ''});
    const [fileURL, setFileURL] = useState(null);
    const [fileName, setFileName] = useState('');
    const ethers = require("ethers");
    const [message, updateMessage] = useState('');
    // 必须声明在下面那个 `if (!isOpen) return null` 之前，
    // 否则 isOpen 由 false 变 true 时 hook 的调用顺序会变，React 会报错。
    const listBtnRef = useRef(null);

    if (!isOpen) return null;

    // 禁用态只切 disabled 属性，视觉交给 app.css 里的 .btn:disabled。
    // 旧写法是直接设 style.backgroundColor，但 .btn--primary 用的是
    // `background: var(--grad)`（background-image），background-color 画在它
    // 下面、被完全盖住，只有 opacity 真正看得出来；而 enableButton 里写死的
    // #A500FF 更是 Tailwind 时代的旧紫色，和现在的 --violet 毫无关系。
    function disableButton() {
        if (listBtnRef.current) listBtnRef.current.disabled = true;
    }

    function enableButton() {
        if (listBtnRef.current) listBtnRef.current.disabled = false;
    }

    //This function uploads the NFT image to IPFS
    async function OnChangeFile(e) {
        var file = e.target.files[0];
        //check for file extension
        try {
            //upload the file to IPFS
            disableButton();
            updateMessage("Uploading image.. please dont click anything!")
            const response = await uploadFileToIPFS(file);
            if(response.success === true) {
                enableButton();
                updateMessage("")
                setFileName(file.name);
                console.log("Uploaded image to Pinata: ", response.pinataURL)
                setFileURL(response.pinataURL);
            } else {
                // Pinata 失败时返回 {success:false} 而不抛异常，必须在这里恢复按钮，否则用户只能刷新页面
                enableButton();
                updateMessage("Image upload failed, please try again");
                console.log("Failed to upload image", response.message);
            }
        }
        catch(e) {
            console.log("Error during file upload", e);
            enableButton();
            updateMessage("Image upload failed, please try again");
        }
    }

    //This function uploads the metadata to IPFS
    async function uploadMetadataToIPFS() {
        const {name, description, series, price} = formParams;
        //Make sure that none of the fields are empty
        if( !name || !description || !price || !fileURL)
        {
            updateMessage("Please fill all the fields!")
            return -1;
        }

        const nftJSON = {
            name, description, price, image: fileURL
        }

        // 系列是选填的：这个字段是后加的，链上已经铸造的 NFT 元数据里没有它，
        // 所以读取侧一律按「可能不存在」处理；这里留空就不写进 JSON，
        // 而不是写一个空字符串，免得卡片上出现一个空的系列标签。
        if (series.trim()) nftJSON.series = series.trim();

        try {
            //upload the metadata JSON to IPFS
            const response = await uploadJSONToIPFS(nftJSON);
            if(response.success === true){
                console.log("Uploaded JSON to Pinata: ", response)
                return response.pinataURL;
            }
        }
        catch(e) {
            console.log("error uploading JSON metadata:", e)
        }
    }

    async function listNFT(e) {
        e.preventDefault();

        //Upload data to IPFS
        try {
            const metadataURL = await uploadMetadataToIPFS();
            if(metadataURL === -1)
                return;
            //After adding your Hardhat network to your metamask, this code will get providers and signers
            const provider = new ethers.providers.Web3Provider(window.ethereum);
            const signer = provider.getSigner();
            disableButton();
            updateMessage("Uploading NFT(takes 5 mins).. please dont click anything!")

            //Pull the deployed contract instance
            let contract = new ethers.Contract(Marketplace.address, Marketplace.abi, signer)

            //massage the params to be sent to the create NFT request
            const price = ethers.utils.parseUnits(formParams.price, 'ether')
            let listingPrice = await contract.getListPrice()
            listingPrice = listingPrice.toString()

            //actually create the NFT
            let transaction = await contract.createToken(metadataURL, price, { value: listingPrice })
            await transaction.wait()

            alert("Successfully listed your NFT!");
            enableButton();
            updateMessage("");
            updateFormParams({ name: '', description: '', series: '', price: ''});
            setFileURL(null);
            setFileName('');
            if (onListed) onListed();
            onClose();
        }
        catch(e) {
            alert( "Upload error"+e )
        }
    }

    return (
        <div className="modal" role="dialog" aria-modal="true" aria-label="上架我的 NFT">
            {/* Backdrop */}
            <div className="modal__backdrop" onClick={onClose}></div>

            {/* Modal Card */}
            <div className="modal__panel modal__panel--form">
                <button
                    className="modal__close"
                    onClick={onClose}
                    aria-label="关闭"
                >
                    ✕
                </button>

                <h2 className="create__title">上架我的 NFT</h2>

                <form>
                    {/* 两栏：左栏四个字段，右栏图片拖拽区。右栏靠 .sell-form
                        默认的 stretch 撑满整列，样式见 app.css。
                        消息行和提交按钮留在网格外，在两栏之下通栏。 */}
                    <div className="sell-form">
                        <div className="sell-form__col">
                            <div className="field">
                                <label className="field__label" htmlFor="name">名称</label>
                                <input
                                    className="field__input"
                                    id="name"
                                    type="text"
                                    placeholder="Axie#4563"
                                    onChange={e => updateFormParams({...formParams, name: e.target.value})}
                                    value={formParams.name}
                                />
                            </div>

                            <div className="field">
                                <label className="field__label" htmlFor="description">描述</label>
                                <textarea
                                    className="field__textarea"
                                    id="description"
                                    rows="5"
                                    placeholder="讲讲这件作品背后的故事…"
                                    value={formParams.description}
                                    onChange={e => updateFormParams({...formParams, description: e.target.value})}
                                />
                            </div>

                            <div className="field">
                                <label className="field__label" htmlFor="series">
                                    系列 <span className="field__optional">选填</span>
                                </label>
                                <input
                                    className="field__input"
                                    id="series"
                                    type="text"
                                    placeholder="Astral Bloom"
                                    onChange={e => updateFormParams({...formParams, series: e.target.value})}
                                    value={formParams.series}
                                />
                            </div>

                            <div className="field">
                                <label className="field__label" htmlFor="price">价格（ETH）</label>
                                <input
                                    className="field__input"
                                    id="price"
                                    type="number"
                                    placeholder="最低 0.01 ETH"
                                    step="0.01"
                                    value={formParams.price}
                                    onChange={e => updateFormParams({...formParams, price: e.target.value})}
                                />
                            </div>
                        </div>

                        <div className="sell-form__upload">
                            <div className="field">
                                <span className="field__label">上传图片（小于 500 KB）</span>
                                {/* .dropzone 做成 <label> 包住真实的 file input，
                                    点击拖拽区即触发选择，handler 还是原来那个 */}
                                <label className="dropzone" htmlFor="image">
                                    <div className="dropzone__icon">⤒</div>
                                    <div>点击选择图片</div>
                                    {fileName
                                        ? <span className="dropzone__filename">{fileName}</span>
                                        : <span className="dropzone__hint">PNG、JPG、GIF</span>}
                                </label>
                                <input
                                    id="image"
                                    type="file"
                                    style={{ display: 'none' }}
                                    onChange={OnChangeFile}
                                />
                            </div>
                        </div>
                    </div>

                    {message && <div className="state state--error">{message}</div>}

                    <button
                        ref={listBtnRef}
                        onClick={listNFT}
                        className="btn btn--primary btn--lg"
                        style={{ width: '100%', marginTop: 24 }}
                    >
                        上架
                    </button>
                </form>
            </div>
        </div>
    )
}
